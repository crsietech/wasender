# WASender

WASender is a desktop app for managing WhatsApp conversations, sending campaigns, building chatbots, and tracking business leads. It stores app data locally. WhatsApp, lead sources, and remote MCP servers require a network connection.

[Installation](#installation) · [First run](#first-run) · [Feature guide](#feature-guide) · [Build the installer](#build-a-64-bit-windows-installer) · [Troubleshooting](#troubleshooting)

## Installation

### Windows installer

**[Download WASender 1.0.10 for Windows (64-bit)](https://github.com/crsietech/wasender/releases/download/v1.0.10/WASender-Setup-1.0.10-x64.exe)**. Close any open copy of WASender, then run the downloaded installer. Windows may show a publisher prompt because the installer is unsigned.

### macOS

Download [Apple Silicon](https://github.com/crsietech/wasender/releases/download/v1.0.10/WASender-1.0.10-mac-arm64.zip) or [Intel](https://github.com/crsietech/wasender/releases/download/v1.0.10/WASender-1.0.10-mac-x64.zip). Extract the ZIP and move WASender.app to Applications.

These experimental builds were packaged on Linux and have not been launch-tested on macOS. They are ad-hoc signed without Apple Developer ID or notarization, so macOS may block them.

### Linux (x86-64)

[Download the WASender 1.0.10 AppImage](https://github.com/crsietech/wasender/releases/download/v1.0.10/WASender-1.0.10-linux-x86_64.AppImage). In the download folder, run the following commands.

```sh
chmod +x WASender-1.0.10-linux-x86_64.AppImage
./WASender-1.0.10-linux-x86_64.AppImage
```

For browser-based scraping, set `PUPPETEER_EXECUTABLE_PATH` to the full path of your installed Chrome executable before launching the app.

See [GitHub Releases](https://github.com/crsietech/wasender/releases) for release notes and the installer checksum.

To create your own installer, follow [Run from source](#run-from-source) to install the dependencies, then [build the Windows installer](#build-a-64-bit-windows-installer).

### Run from source

Install Git and Node.js 22.12 or a later Node.js 22 release, with npm. In PowerShell, run the following commands.

```powershell
git clone https://github.com/crsietech/wasender.git
cd wasender
npm ci
npm run electron:start
```

`npm run electron:start` opens the desktop app and enables its WhatsApp and SQLite features.

## First run

1. Open **Accounts → Add Account**, give the account a name, and click **Connect**.
2. On your phone, open WhatsApp and choose **Linked Devices → Link a Device**. Scan the QR code shown in WASender.
3. Once the account shows **Connected**, open **Chats** to send a text message. To send to a list, open **Campaigns**, create a draft, and review the recipients before starting.

## Feature guide

| Screen | What you can do |
| --- | --- |
| [Dashboard](#dashboard) | See account, contact, campaign, and chatbot totals |
| [Accounts](#accounts-and-whatsapp-web) | Link accounts, edit connection settings, and open WhatsApp Web |
| [Chats](#chats-and-message-sync) | Read replies, use saved contacts, and send messages |
| [Contacts](#contacts) | Import, label, search, export, and message saved contacts |
| [Campaigns](#campaigns-and-send-reports) | Import recipients, personalize messages, review sends, and export reports |
| [Chatbot](#chatbots) | Build, test, and activate automated reply workflows |
| [Scraper](#lead-scraper) | Collect published business details and save or export results |
| [Leads](#lead-follow-ups) | Check phone format and track follow-up dates, stages, and notes |
| [MCP Client](#mcp-client) | Connect to a WebSocket bridge and run exposed tools |
| [Settings](#settings-and-app-lock) | Configure the app PIN and review storage protections |

## Dashboard

The Dashboard summarizes WhatsApp accounts, contacts, campaigns, and active chatbots. Use the account overview to check connection status or the quick actions to jump to another screen.

## Accounts and WhatsApp Web

1. Open **Accounts → Add Account**, enter a name, and choose **Direct Connection (No Proxy)**, HTTP, or SOCKS5 as appropriate for your network. Save the account.
2. Select **Connect**. On the primary phone, open WhatsApp, choose **Linked Devices → Link a Device**, and scan the QR code shown in WASender.
3. Wait for **Connected**. Choose **Disconnect** to close the app’s connection. When the saved WhatsApp session is still valid, **Connect** can reuse it.

Each account has its own settings and chat history. **WhatsApp Web** on the account card opens a separate browser window and remembers that window’s login. **Open in default browser** uses the profile already active in your regular browser. Check which account the web interface displays before sending. The first time you use a new browser profile, link it on WhatsApp Web with a QR code or choose **Link with phone number** and confirm the one-time code on your primary phone. WASender’s app connection and a web browser’s connection are separate linked sessions. [WhatsApp phone-number linking guide](https://faq.whatsapp.com/1324084875126592/)

## Chats and message sync

1. Select a connected account using the picker at the top of **Chats**.
2. Open a conversation from **Chats**, look up a saved contact in the **Contacts** tab, or click **+** and enter a phone number with its country code.
3. Type a message and press **Send**. Open **Canned Responses** beside the composer to insert a preset reply you can edit before sending.
4. Live replies appear when you are at the bottom of the chat. If you are reading older messages, use **Jump to reply**. The refresh button reloads the chat list and open conversation.

Incoming and outgoing messages share one thread when WhatsApp supplies the mapping between the phone number and its private ID. A chat may show **WhatsApp User** while the name or number is unavailable. Sync uses the messages and history provided to the linked account, so older conversations may be incomplete. Incoming media can appear as a type or caption. The composer sends text. Removing a chat from the sidebar hides it locally.

## Contacts

- Use **Add Contact** to add a name, an international phone number, and optional email, notes, and label. Edit a contact from its row.
- Use **Labels** to create colored labels. Filter by label or search by name and phone.
- Choose **Import CSV** to add contacts. The header needs a `Phone`, `Mobile`, or `Number` column. `Name`, `Email`, and `Notes` are optional. The importer skips phone numbers already saved and rows without a phone number. **Export** exports the full contact list.
- Use a contact’s **Send Message** action for a quick text message from a connected account, or choose them in the inbox’s **Contacts** tab to see the conversation.

### Example contact CSV

```csv
Name,Phone,Email,Notes
Ramesh Sharma,+12025550101,ramesh@example.com,Asked about appointment availability
```

## Campaigns and send reports

### Create and review a campaign

1. Open **Campaigns → New Campaign**. Name the campaign and select one or more connected sending accounts.
2. Paste one phone number per line, choose a saved lead category and click **Add numbers**, or upload an Excel or CSV file. For uploads, the app uses the first sheet. Format phone numbers as text with a country code, and map **Phone column**, **Name column**, and optional **Last name column**. Check the sample rows before saving.
3. Write the message or choose a saved template. Use `{{name}}` for the recipient name and `{{phone}}` for the normalized phone digits. If the name stays blank after matching saved contact data, the message uses `there`. Open **Templates** to create or delete reusable messages. You can start with a demo and customize the text before saving.
4. Choose **Fixed delay** or **Delay range** in seconds and set the campaign’s daily limit. The app assigns queued recipients across the selected accounts. The limit counts successful send attempts for that campaign on the local calendar day.
5. Click **Create Campaign → Review campaign**. Check eligible recipients, the number that can be sent to today, opt-outs, duplicates, invalid numbers, missing names, and rendered message samples. Click **Start sending** once the review is correct.

### Example campaign spreadsheet

```csv
First Name,Last Name,Phone
Ramesh,Sharma,+12025550101
Asha,Patel,+12025550102
```

### Monitor, pause, and export

- Use **Pause campaign** to stop the queue before further attempts and **Review resume → Resume sending** to continue. Review again if the app reports that the recipient list changed. A draft can be edited before it has started. For a different message or audience after sending starts, create a new draft.
- Open **Send log** to search by name or number and filter by status. The log includes queued, sending, sent, failed, skipped, opted-out, and unconfirmed attempts where applicable. **Sent** means the send attempt completed. Delivery and read receipts are separate WhatsApp signals.
- **Export full CSV** downloads every logged row, including the recipient, status, failure reason or other details, UTC timestamps, and observed delay in milliseconds. Observed delay is the time from the previous attempt’s finish to the next attempt’s start, including any pause. The first attempt has no observed delay.
- A direct **STOP** reply opts the matched number out of future campaigns across accounts, including when the number is imported again. WASender checks again before each send. The review flags STOP replies waiting for WhatsApp to supply a phone mapping. Delay and daily limits control scheduling. Send campaigns to recipients who have agreed to receive them.

## Chatbots

1. Open **Chatbot → Add a chatbot**. Choose a starter such as **Welcome bot**, **Order status**, or **Support triage**, or choose **Custom reply** and enter the trigger and reply yourself.
2. Choose the bot to open its canvas. Drag in blocks and connect their handles. Click a block to edit its settings.
3. Click **Test chatbot** and type a sample customer message. The preview uses the current canvas, including unsaved changes. It shows the trigger result, condition path, and rendered reply without sending to WhatsApp. If the bot pauses for an answer, enter a **Next customer reply**. Use **Reset test** to start over.
4. Click **Save Builder**, select the connected accounts that should use the bot, and click **Activate**. Use **Deactivate** to turn the bot off. Changing the saved workflow or deactivating it clears that bot’s pending reply state.

| Block | Use |
| --- | --- |
| **Trigger** | Start on any message, a keyword or comma-separated keywords, an exact phrase, a prefix, or a regex pattern |
| **Response** | Send text using variables such as `{{name}}`, `{{message}}`, or `{{lastInput}}` |
| **Condition** | Check a variable using equality, contains, prefix, suffix, or existence rules. Connect the **Yes** and **No** outputs |
| **Delay** | Wait 1–60 seconds before continuing |
| **Wait for reply** | Pause the conversation until the next customer message and save it under a variable such as `orderNumber` |
| **End** | Finish the workflow |

For an order inquiry, connect **Trigger → Response → Wait for reply → Condition → Response → End**. Ask for the order number in the first response, save the answer as `orderNumber`, and use `{{orderNumber}}` in the next response. The **Order status** template includes a ready-made capture flow. Captured replies are stored locally while waiting for the next step. Existing legacy AI and API blocks cannot run in an active workflow.

## Lead scraper

1. Open **Scraper**, enter a business keyword and a city or location, and select a source. For Google Maps, choose **Phone country** to convert valid local numbers to international format. For example, **India (+91)** changes `09876543210` to `+919876543210`. The default **Keep Maps format** leaves numbers unchanged.
2. Choose **Max Results** from 1 to 1,000. For OpenStreetMap, you can narrow the results with **Only listings with a published email**. Try a supported category such as `dentist` and a specific city or coordinates.
3. Select **Start Scraper**. You can use **Stop Scraping** and keep results collected so far.
4. Use **Save to Lead Manager**, enable **Auto-save leads to Manager** for the run, or choose **Export CSV** to download the result list.

| Source | What to expect |
| --- | --- |
| OpenStreetMap | Uses public map data without a login or Chrome. Fields depend on what contributors published |
| Google Maps, Justdial, Sulekha | Use Chrome to read public listings. Results depend on what the site displays and whether the page is accessible |

The results can include a business name, phone, email, website, and location. **Not listed** means the scraper found no usable value. Directory sign-in prompts, blocked pages, or missing listings can stop a run or leave fields blank. Look at **Status** for the reported error. Bing Maps and IndiaMART are outside the current source list. OpenStreetMap exports include [OpenStreetMap attribution](https://www.openstreetmap.org/copyright).

## Lead follow-ups

1. Save a result from **Scraper**, then open **Leads**.
2. Click the lead’s stage in the **Follow-up** column. Enter notes, choose a follow-up date, and set the stage to **New**, **Contacted**, **Replied**, or **Closed**. Click **Save follow-up**.
3. Open the filters to find a stage or select **Due or overdue**. This shows dated, non-closed leads due by today. The date is a tracking field in the list.
4. Use **Check phone format** to identify missing numbers, invalid formats, and numbers that need a country code. This is a format check. It leaves the follow-up stage unchanged.
5. To export, choose **Filtered leads**, **Selected leads**, or **All leads**, then click **Export CSV**. The export includes follow-up details for saved leads. Use the row actions to remove individual leads or delete selected rows together.

## MCP Client

Open **MCP Client**, enter the `ws://` or `wss://` address of a compatible MCP WebSocket bridge, and select **Connect**. Choose an item under **Available Tools**, enter its arguments as a JSON object, and click **Run Tool**. The response appears under **Execution Result**. The **Resources** list displays resource names and URIs advertised by the server. **Disconnect** closes the connection. The app expects an existing WebSocket bridge. It does not launch a server.

## Settings and app lock

Open **Settings → About** for the developer credit and website.

Open **Settings → App Lock**, enter and confirm a PIN of 4–8 digits, and click **Enable App Lock**. Use the title bar’s lock button to lock the interface immediately. The app also asks for the PIN on startup when the lock is enabled. To change it, disable the lock with the current PIN and enable it with a new PIN. The app starts with the lock disabled before a PIN is configured.

The PIN protects access to the interface. The database and local profile remain on disk. On Windows, the installed app normally stores them under `%APPDATA%\WASender`, with the database in `wasender.db`. The app stores an encrypted session copy in the database and maintains its linked-device files in `sessions`. Operating-system protection for the encryption key depends on Electron safe storage. Close the app before backing up its profile. A restored profile on a different Windows account or computer may require relinking WhatsApp.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run electron:start` | Compile the main process and preload, start Vite, and open the desktop app |
| `npm run electron:dev` | Run the same desktop development workflow |
| `npm run dev` | Open the browser UI preview with mock data where available |
| `npm run check` | Type-check the UI, Electron main process, and preload |
| `npm run build` | Run type checks and build the production UI |
| `npm run electron:rebuild` | Rebuild the SQLite module if its binary no longer matches Electron |
| `npm run build:electron` | Compile and package the desktop app |

## Build a 64-bit Windows installer

Run `npm ci` first if you have just cloned the repository. Then run the build from the project folder in PowerShell.

```powershell
npm run electron:compile
npm run build
.\node_modules\.bin\electron-builder.cmd --win nsis --x64 --config.electronDist=node_modules/electron/dist
```

The output is `release\WASender Setup <version>.exe`. The unpacked app is `release\win-unpacked\WASender.exe`. The version comes from `package.json`.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Chrome missing when running the scraper | Install Chrome in a standard Windows location, or run `npx puppeteer browsers install chrome` from the source folder to install the compatible browser |
| Browser preview has no live WhatsApp data | Start the desktop app with `npm run electron:start` |
| SQLite native module error | Run `npm run electron:rebuild`, then restart the desktop app |
| A campaign cannot start | Confirm that the selected accounts are connected, the review has eligible recipients, and the campaign has remaining daily capacity |
| WhatsApp Web asks to link again | Reopen the same account’s Web window or the same browser profile. If its link expired, link again from the primary phone |
| A directory returns no results | Check **Status**, the spelling of the category and city, and whether the directory publicly provides the requested information |

For a reproducible problem, include the WASender version, the screen you used, and the exact error message. Remove phone numbers and account details from screenshots or logs before posting. [Report an issue on GitHub](https://github.com/crsietech/wasender/issues)

## Code overview

| Area | Where to look |
| --- | --- |
| UI routes and sidebar | [App.tsx](src/App.tsx) and [Sidebar.tsx](src/components/Sidebar.tsx) |
| Desktop startup and access from the UI | [main.ts](electron/main.ts), [preload.ts](electron/preload.ts), and [API types](src/vite-env.d.ts) |
| Accounts, message history, and thread matching | [session-manager.ts](electron/services/session-manager.ts), [account handlers](electron/ipc/accounts.ts), and [message handlers](electron/ipc/messages.ts) |
| Campaign review, queue, and reporting | [bulk-sender.ts](electron/services/bulk-sender.ts), [campaign import](src/campaignImport.ts), and [send log](src/components/CampaignSendLog.tsx) |
| Chatbot test and live execution | [flow-rules.ts](electron/services/flow-rules.ts) and [flow-executor.ts](electron/services/flow-executor.ts) |
| Scraping and saved leads | [scraper.ts](electron/services/scraper.ts) and [lead handlers](electron/ipc/leads.ts) |
| Local tables and migrations | [database.ts](electron/services/database.ts) |

The renderer talks to Electron through the typed `window.wasender` bridge. Campaigns call `bulk.reviewCampaign(id)` before `bulk.startCampaign(id, token)`. Chatbot preview and live execution share the same trigger, condition, and template rules. Message history, campaign logs and opt-outs, waiting chatbot replies, contacts, and lead notes are kept in SQLite.


**Developed by Crsie** · [crsie.com](https://crsie.com/)

**Contact us** · [crsietech@gmail.com](mailto:crsietech@gmail.com)
