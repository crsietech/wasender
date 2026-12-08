import { searchOpenStreetMap } from './openstreetmap.js'
import puppeteer from 'puppeteer-extra'
import StealthPlugin from 'puppeteer-extra-plugin-stealth'
import https from 'node:https'
import { setTimeout as delay } from 'node:timers/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { SocksProxyAgent } from 'socks-proxy-agent'

puppeteer.use(StealthPlugin())

function findInstalledChrome() {
  if (process.platform !== 'win32' || process.env.PUPPETEER_EXECUTABLE_PATH) return undefined
  const installRoots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
  for (const root of installRoots) {
    if (!root) continue
    const executable = path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')
    if (existsSync(executable)) return executable
  }
}

export interface ScraperConfig {
  keyword: string
  location: string
  source: string
  maxResults: number
  proxy?: string
  emailOnly?: boolean
}

export async function runScraper(config: ScraperConfig, signal: AbortSignal, onProgress: (lead: any) => void) {
  if (config.source === 'openstreetmap') {
    const leads = await searchOpenStreetMap(config.keyword, config.location, config.maxResults, signal, config.emailOnly === true)
    for (const lead of leads) {
      if (signal.aborted) break
      onProgress(lead)
    }
    return
  }
  let browserInstance: Awaited<ReturnType<typeof puppeteer.launch>> | undefined
  let closing: Promise<void> | undefined
  const closeBrowser = () => {
    if (browserInstance) closing ??= browserInstance.close().catch(() => {})
    return closing
  }
  const handleAbort = () => { void closeBrowser() }
  signal.addEventListener('abort', handleAbort, { once: true })

  try {
    let proxyList: string[] = []

    if (config.proxy && config.proxy.trim() !== '') {
      let proxyInput = config.proxy.trim()
      // Detect if user pasted a proxy list URL
      if (proxyInput.startsWith('http') && (proxyInput.includes('.txt') || proxyInput.includes('raw.githubusercontent') || proxyInput.includes('api'))) {
        try {
          const res = await fetch(proxyInput, { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) })
          const text = await res.text()
          proxyList = text.split('\n').map(l => l.trim()).filter(l => l.length > 5 && l.includes(':'))
          // Shuffle to avoid dead proxies clustering at the top
          proxyList = proxyList.sort(() => 0.5 - Math.random())
        } catch (e) {
          throw new Error('Failed to fetch proxy list from the provided URL.')
        }
      } else {
        proxyList = [proxyInput]
      }
    }

    if (proxyList.length === 0) proxyList = ['']

    let maxAttempts = Math.min(proxyList.length, 20) 
    let workingProxy: string | null = null
    
    // Silently and quickly test proxies in Node before launching Chromium
    // This stops the blank Chromium screen from flashing rapidly across 20 dead proxies
    if (proxyList[0] !== '') {
       // Optional: Fire an event to UI that we are testing proxies?
       // For now, we just test sequentially or concurrently. We'll do sequentially but fast timeout.
       for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (signal.aborted) break;
          
          let currentProxy = proxyList[attempt]
          if (!currentProxy.includes('://')) {
            currentProxy = `http://${currentProxy}`
          }
          if (currentProxy.startsWith('https://')) {
            currentProxy = currentProxy.replace('https://', 'http://')
          }

          try {
            const isWorking = await new Promise<boolean>((resolve) => {
                let agent: any
                if (currentProxy.startsWith('socks')) {
                  agent = new SocksProxyAgent(currentProxy)
                } else {
                  agent = new HttpsProxyAgent(currentProxy)
                }
                
                const req = https.request('https://www.google.com/maps', {
                  agent,
                  method: 'HEAD',
                  timeout: 4000 // Fast 4 second timeout per proxy
                }, (res) => {
                  resolve(res.statusCode !== undefined)
                })
                
                req.on('error', () => resolve(false))
                req.on('timeout', () => { req.destroy(); resolve(false) })
                req.end()
            })

            if (isWorking) {
               workingProxy = currentProxy
               break // Found a good one!
            }
          } catch (e) {
             // Proxy failed to test
          }
       }

       if (!workingProxy && !signal.aborted) {
          throw new Error('All provided proxies failed to connect. Ensure your proxies are active.')
       }
    }

    if (signal.aborted) return
    
    const args = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-web-security']
    if (workingProxy) {
       args.push(`--proxy-server=${workingProxy}`)
    }

    browserInstance = await puppeteer.launch({
      headless: false,
      executablePath: findInstalledChrome(),
      args,
      defaultViewport: null,
    })

    if (signal.aborted) return
    const page = await browserInstance.newPage()
    
    try {
      let response
      const query = encodeURIComponent(`${config.keyword} in ${config.location}`)
      
      if (config.source === 'google-maps') {
        response = await page.goto(`https://www.google.com/maps/search/${query}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
      } else if (config.source === 'justdial') {
        // Justdial routing
        const jdQuery = encodeURIComponent(config.keyword.replace(/\s+/g, '-'))
        const jdLoc = encodeURIComponent(config.location.split(',')[0].trim().replace(/\s+/g, '-'))
        response = await page.goto(`https://www.justdial.com/${jdLoc}/${jdQuery}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
      } else if (config.source === 'sulekha') {
        const slug = (value: string) => value.toLowerCase().normalize('NFKC')
          .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        const city = slug(config.location.split(',')[0])
        const category = slug(config.keyword)
        if (!city || !category) throw new Error('Enter a Sulekha service category and an Indian city.')
        const aliases: Record<string, string> = {
          'interior-design': 'interior-designers-decorators',
          'interior-designers': 'interior-designers-decorators',
          'interior-designers-and-decorators': 'interior-designers-decorators',
          'moving-companies': 'packers-and-movers',
          'movers-and-packers': 'packers-and-movers',
        }
        const categoryPath = Object.prototype.hasOwnProperty.call(aliases, category) ? aliases[category] : category
        const navigation = { waitUntil: 'domcontentloaded', timeout: 20000 } as const
        response = await page.goto(`https://www.sulekha.com/${categoryPath}/${city}`, navigation)
        if (response?.status() === 404) {
          const directory = await page.goto(`https://www.sulekha.com/${city}-city`, navigation)
          const categoryLinks: { label: string; href: string }[] = directory?.ok()
            ? await page.evaluate(() => {
                const doc = (globalThis as any).document
                return Array.from(doc.querySelectorAll('a[href]'), (link: any) => ({
                  label: link.textContent.trim(),
                  href: link.href,
                }))
              })
            : []
          const match = categoryLinks.find(link => {
            if (!link.href.startsWith('https://www.sulekha.com/')) return false
            const url = new URL(link.href)
            const segments = url.pathname.split('/').filter(Boolean)
            return url.origin === 'https://www.sulekha.com' && segments.length === 2 && segments[1] === city &&
              (slug(link.label) === category || segments[0] === categoryPath)
          })
          if (match) response = await page.goto(match.href, navigation)
          if (!match || response?.status() === 404) {
            throw new Error('Sulekha has no matching page for this service and city. Try a listed service such as packers and movers or interior designers.')
          }
        }
      }
      if (response && !response.ok()) throw new Error(`HTTP ${response.status()}`)
    } catch (navErr: any) {
      throw new Error(`Failed to load target website. ${navErr.message}`)
    }

    const activePage = page

    if (signal.aborted) return

    // Basic Google Maps Scraper logic proceeding with activePage
    if (config.source === 'google-maps') {
      let count = 0
      let processedCount = 0
      const processedListings = new Set<string>()
      
      // Wait for the results pane to load
      await activePage.waitForSelector('div[role="feed"]', { timeout: 15000 })
      
      while (!signal.aborted && count < config.maxResults) {
        // Collect currently visible items
        let results = await activePage.$$('div[role="feed"] > div > div > a')
        
        for (let i = processedCount; i < results.length && count < config.maxResults; i++) {
          if (signal.aborted) break;
          processedCount++;
          
          try {
            // Re-fetch the elements to prevent 'Node is detached from document' errors on re-renders
            results = await activePage.$$('div[role="feed"] > div > div > a')
            if (!results[i]) continue;

            const listingUrl = await results[i].evaluate(el => el.getAttribute('href'))
            const listingId = listingUrl?.match(/!1s([^!/?&#]+)/)?.[1]
            if (listingId && processedListings.has(listingId)) continue
            const previousHeading = await activePage.evaluate(() =>
              (globalThis as any).document.querySelector('h1.DUwDvf')?.textContent?.trim() || '',
            )
            await results[i].click()
            await activePage.waitForFunction((previous, id) => {
              const doc = (globalThis as any).document
              const heading = doc.querySelector('h1.DUwDvf')?.textContent?.trim()
              return Boolean(heading && (heading !== previous || (id && doc.location.href.includes(id))))
            }, { timeout: 7000 }, previousHeading, listingId)
            if (listingId) processedListings.add(listingId)
            
            const businessName = await activePage.evaluate(() => {
              const doc = (globalThis as any).document
              const h1 = doc.querySelector('h1.DUwDvf')
              return h1 ? h1.innerText : 'Unknown'
            })
            
            const phone = await activePage.evaluate(() => {
              const doc = (globalThis as any).document
              const buttons = Array.from(doc.querySelectorAll('button')) as any[]
              const phoneBtn = buttons.find(b => b.getAttribute('data-item-id')?.startsWith('phone:'))
              return phoneBtn ? phoneBtn.getAttribute('aria-label')?.replace('Phone: ', '').trim() : ''
            })

            const address = await activePage.evaluate(() => {
              const doc = (globalThis as any).document
              const buttons = Array.from(doc.querySelectorAll('button')) as any[]
              const addrBtn = buttons.find(b => b.getAttribute('data-item-id')?.startsWith('address:'))
              return addrBtn ? addrBtn.getAttribute('aria-label')?.replace('Address: ', '').trim() : ''
            })

            const website = await activePage.evaluate(() => {
              const doc = (globalThis as any).document
              const anchor = doc.querySelector('a[data-item-id="authority"]')
              return anchor ? anchor.getAttribute('href') : ''
            })

            const email = await activePage.evaluate(() => {
              const doc = (globalThis as any).document
              // Try to find a mailto link on the page
              const emailAnchor = doc.querySelector('a[href^="mailto:"]')
              if (emailAnchor) {
                 return emailAnchor.getAttribute('href')?.replace('mailto:', '').trim() || ''
              }
              // Sometimes emails are just in text, searching loosely might be error prone,
              // but we can try to look at buttons containing '@'
              const textNodes = Array.from(doc.querySelectorAll('button, a, div')) as any[]
              for (const el of textNodes) {
                 const text = el.innerText || ''
                 if (text.includes('@') && text.includes('.') && text.length > 5 && text.length < 50 && !text.includes(' ') && !text.includes('\n')) {
                    if (text.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
                       return text.trim()
                    }
                 }
              }
              return ''
            })

            if (businessName && businessName !== 'Unknown') {
               const lead = {
                 listingId: listingId ? `google-maps:${listingId}` : undefined,
                 business: businessName,
                 phone: phone || 'N/A',
                 email: email || '',
                 city: config.location,
                 address: address || '',
                 website: website || '',
                 source: 'Google Maps'
               }
               onProgress(lead)
               count++
            }

            // Click the 'Back' button to return to the search results feed
            await activePage.evaluate(() => {
              const doc = (globalThis as any).document
              const backBtn = doc.querySelector('button[aria-label="Back"]') || doc.querySelector('button.hYBOPe')
              if (backBtn) backBtn.click()
            })
            // Wait a moment for the sliding animation to return to the feed
            await delay(1000, undefined, { signal })

          } catch (itemErr) {
            if (signal.aborted) throw itemErr
            console.error('Failed parsing a Google Maps listing:', itemErr)
          }
        }

        if (signal.aborted || count >= config.maxResults) break;

        // Scroll the feed pane to load more
        const lastScrollHeight = await activePage.evaluate(() => {
          const doc = (globalThis as any).document
          const feed = doc.querySelector('div[role="feed"]')
          if (feed) {
            feed.scrollTop = feed.scrollHeight
            return feed.scrollHeight
          }
          return 0
        })

        await delay(3000, undefined, { signal }) // wait for network fetch after scroll

        // Automatic stop if we've reached the end of the list (height didn't change)
        const newScrollHeight = await activePage.evaluate(() => {
          const doc = (globalThis as any).document
          const feed = doc.querySelector('div[role="feed"]')
          return feed ? feed.scrollHeight : 0
        })
        
        const isEndOfList = await activePage.evaluate(() => {
           const doc = (globalThis as any).document
           return doc.body.innerText.includes("You've reached the end of the list.") || doc.body.innerText.includes("No results found");
        })

        if (newScrollHeight === lastScrollHeight || isEndOfList) {
           break; // Stop loop automatically - no more leads can be extracted
        }
      }
      if (processedCount && !count && !signal.aborted) {
        throw new Error('Google Maps displayed results, but their business details could not be read.')
      }
    } else if (config.source === 'justdial') {
        let count = 0;
        let processedCount = 0;
        const processedListings = new Set<string>()
        await activePage.waitForSelector('.resultbox', { timeout: 15000 }).catch(error => {
          if (signal.aborted) throw error
          throw new Error('Justdial did not expose a public results list for this search. Try a different category or city.')
        })
        
        while (!signal.aborted && count < config.maxResults) {
            // Dismiss popup if it exists
            await activePage.evaluate(() => {
               const doc = (globalThis as any).document;
               const closeBtn = doc.querySelector('.jsx-b9f12ab8e4e04811.loginPopUpCloseBtn'); // common jd popup close btn
               if(closeBtn) (closeBtn as any).click();
            }).catch(()=>{});

            let results = await activePage.$$('.resultbox');
            
            for (let i = processedCount; i < results.length && count < config.maxResults; i++) {
                if (signal.aborted) break;
                processedCount++;
                try {
                    const businessName = await results[i].$eval('h2', (el: any) => el.innerText.trim()).catch(() => 'Unknown');
                    
                    const contact = await results[i].evaluate((el: any) => {
                      const tel = el.querySelector('a[href^="tel:"]')
                      const phone = tel?.getAttribute('href')?.replace(/^tel:/i, '') ||
                        el.querySelector('.callcontent')?.innerText || ''
                      const mail = el.querySelector('a[href^="mailto:"]')
                      const email = mail?.getAttribute('href')?.replace(/^mailto:/i, '') ||
                        (el.innerText || '').match(/[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] || ''
                      const website = Array.from(el.querySelectorAll('a[href]')).find((link: any) =>
                        link.matches('a[class*="website" i], a[data-prefid*="website" i], a.weblink') ||
                        /^(?:visit |official )?website$/i.test(link.innerText?.trim() || ''),
                      ) as { href?: string } | undefined
                      const href = el.querySelector('a.title_anchor_tag, h2 a')?.getAttribute('href') || ''
                      const listing = href.match(/\/([^/?#]+)_BZDET(?:[/?#]|$)/i)?.[1]
                      return { phone, email, website: website?.href || '', listingId: listing ? `justdial:${listing}` : undefined }
                    })
                    const address = await results[i].$eval('.resultbox_address .locatcity, .font15.fw400.color111', (el: any) => el.innerText.trim()).catch(() => '')

                    if (businessName && businessName !== 'Unknown') {
                       if (contact.listingId && processedListings.has(contact.listingId)) continue
                       if (contact.listingId) processedListings.add(contact.listingId)
                       onProgress({
                         business: businessName,
                         ...contact,
                         city: config.location,
                         address: address || '',
                         source: 'Justdial'
                       });
                       count++;
                    }
                } catch (error) {
                    if (signal.aborted) throw error
                }
            }
            if (signal.aborted || count >= config.maxResults) break;

            const previousHeight = await activePage.evaluate('document.body.scrollHeight');
            await activePage.evaluate('window.scrollBy(0, 2000)'); // Smooth scroll down
            await delay(1000, undefined, { signal });
            await activePage.evaluate('window.scrollTo(0, document.body.scrollHeight)');
            await delay(3000, undefined, { signal }); // wait for network
            const newHeight = await activePage.evaluate('document.body.scrollHeight');
            
            const newResults = await activePage.$$('.resultbox');
            
            // If we didn't scroll further and no new results loaded, break
            if (newHeight === previousHeight && newResults.length === results.length) {
                break;
            }
        }
        if (processedCount && !count && !signal.aborted) {
          throw new Error('Justdial displayed results, but their business details could not be read.')
        }
    } else if (config.source === 'sulekha') {
          await activePage.waitForSelector('script[type="application/ld+json"], .listing, .sk-card', { timeout: 15000 })
          const structured = await activePage.evaluate(() => {
              const doc = (globalThis as any).document
              const businesses: {
                  id: string; name: string; phone: string; email: string; website: string; city: string; address: string
              }[] = []
              for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
                  let data
                  try {
                      data = JSON.parse(script.textContent || '')
                  } catch {
                      continue
                  }
                  const nodes = Array.isArray(data) ? data : data?.['@graph'] ?? [data]
                  if (!Array.isArray(nodes)) continue
                  for (const node of nodes) {
                      if (node?.['@type'] !== 'ItemList' || !Array.isArray(node.itemListElement)) continue
                      for (const entry of node.itemListElement) {
                          const item = entry?.item
                          if (typeof item?.name !== 'string' || !item.name.trim()) continue
                          const address = item.address
                          businesses.push({
                              id: typeof item['@id'] === 'string' ? item['@id'] : typeof item.url === 'string' ? item.url : '',
                              name: item.name.trim(),
                              phone: typeof item.telephone === 'string' ? item.telephone.replace(/^tel:/i, '').trim() : '',
                              email: typeof item.email === 'string' ? item.email : '',
                              website: typeof item.website === 'string' ? item.website : typeof item.url === 'string' ? item.url : '',
                              city: typeof address?.addressLocality === 'string' ? address.addressLocality : '',
                              address: typeof address === 'string' ? address : [
                                  address?.streetAddress, address?.addressLocality, address?.addressRegion, address?.postalCode,
                              ].filter(part => typeof part === 'string' && part.trim()).join(', '),
                          })
                      }
                  }
              }
              return businesses
          })

          if (structured.length) {
              const seen = new Set<string>()
              let count = 0
              for (const business of structured) {
                  if (signal.aborted || count >= config.maxResults) break
                  const key = business.id || JSON.stringify([business.name, business.address, business.phone])
                  if (seen.has(key)) continue
                  seen.add(key)
                  onProgress({
                      listingId: business.id ? `sulekha:${business.id}` : undefined,
                      business: business.name,
                      phone: business.phone,
                      email: business.email,
                      website: business.website,
                      address: business.address,
                      city: business.city || config.location,
                      source: 'Sulekha',
                  })
                  count++
              }
              return
          }

          let count = 0;
          let processedCount = 0;
          await activePage.waitForSelector('.listing, .sk-card', { timeout: 15000 })
          
          while (!signal.aborted && count < config.maxResults) {
              let results = await activePage.$$('.listing, .sk-card');
              for (let i = processedCount; i < results.length && count < config.maxResults; i++) {
                    if (signal.aborted) break;
                    processedCount++;
                    try {
                        const businessName = await results[i].$eval('h3.title-xlarge, h3', (el: any) => el.innerText.trim()).catch(() => 'Unknown');
                        let phone = await results[i].$eval('a[href^="tel:"]', (el: any) => el.innerText.trim()).catch(() => '');
                        if (!phone) {
                             phone = await results[i].$eval('a[href^="tel:"]', (el: any) => el.getAttribute('href').replace('tel:', '').trim()).catch(() => 'N/A');
                        }
                        const address = await results[i].$eval('.locality span, address', (el: any) => el.innerText.trim()).catch(() => '');

                        // Try to get website link from Sulekha card
                        const website = await results[i].evaluate((el: any) => {
                          const wLink = el.querySelector('a[class*="website"], a.website-link, a[data-type="website"]');
                          if (wLink) return wLink.href || '';
                          // Fallback: any anchor whose href starts with http and not sulekha
                          const anchors = Array.from(el.querySelectorAll('a[href]')) as any[];
                          for (const a of anchors) {
                            const href = a.href || '';
                            if (href.startsWith('http') && !href.includes('sulekha.com')) return href;
                          }
                          return '';
                        }).catch(() => '');

                        // Try to get email from mailto links inside the card
                        const email = await results[i].evaluate((el: any) => {
                          const mailAnchor = el.querySelector('a[href^="mailto:"]');
                          if (mailAnchor) return mailAnchor.href.replace('mailto:', '').trim();
                          const spans = Array.from(el.querySelectorAll('span, p, div')) as any[];
                          for (const s of spans) {
                            const t = (s.innerText || '').trim();
                            if (t.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/) && t.length < 60) return t;
                          }
                          return '';
                        }).catch(() => '');

                        if (businessName && businessName !== 'Unknown') {
                           onProgress({
                             id: `${Date.now()}_su_${count}`,
                             business: businessName,
                             phone: phone || 'N/A',
                             email: email || '',
                             city: config.location,
                             address: address || '',
                             website: website || '',
                             source: 'Sulekha'
                           });
                           count++;
                        }
                    } catch (e) { }
              }
              if (signal.aborted || count >= config.maxResults) break;

              const previousHeight = await activePage.evaluate('document.body.scrollHeight');
              await activePage.evaluate('window.scrollTo(0, document.body.scrollHeight)');
              await activePage.evaluate(() => {
                  const doc = (globalThis as any).document;
                  const lm = doc.querySelector('.load-more button');
                  if(lm) (lm as any).click();
              }).catch(()=>{});
              
              await delay(2000, undefined, { signal });
              const newHeight = await activePage.evaluate('document.body.scrollHeight');
              
              if (newHeight === previousHeight) {
                  break;
              }
          }
    }
  } finally {
    signal.removeEventListener('abort', handleAbort)
    await closeBrowser()
  }
}
