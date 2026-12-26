# JibunDevVital  

> [!IMPORTANT]  
> **Where responsibility ends**  
> **All of JibunDevVital is a reference implementation.**  
> The server, the phones and the clinic's PC are set up and run by its users (clinics) themselves.  
> vital.jibundev.starship.jp is a sample. Do not use it for patients' real records.  
>
> - Change it freely (within AGPL-3.0).  
> - Bugs in the reference implementation, and ideas for improving it, are welcome as [issues](https://github.com/takamitsu-ishioka/vital/issues). There is no guarantee that they will be acted on.  
> - Free. If you feel like it, a donation is welcome (we are not taking donations yet).  

**Not sure you could make or improve it yourself? That is fine.** Tell me what you would like it to do, and I, the author, will help. Estimates are free. → [Services and contact](https://jibundev.starship.jp/services.en.html)  

"vital" for short.  

Turns the heart rate from a wristband into a graph that flows before your eyes.  
One of the things made with JibunDev (JibunDev, the onion, is the maker; this is what it made). To be bundled with JibunDev as an example (a demo, not a medical device).  

## Policy: a reference implementation  

This is a reference implementation. It has only the minimum; whatever more a user wishes for, the user makes.  

- Included: read the band's records, see them, take them out as a file. The table of who wears which band (in the browser only). Sample people  
- Included: a way from the patient's phone to the clinic's PC ("Delivery" below). The server cannot read what passes  
- Included: the heart rate of this moment, on the clinic's screen only while the patient chooses to show it (a second box with the same keys, overwritten every 2 seconds, never kept on the PC). Otherwise the clinic sees the records that have arrived  
- Not included: login, monitoring, emergency alerts. Records arrive about once a day, to look back on at the next visit  
- Every value read from the band goes through to the clinic's screen and the file, under its number if nobody knows what it means  
- The minute measured by 「脈のリズムを測る」 (rhythm of the pulse) also gives a first stress score, with which the band is told to measure stress by itself from then on (`web/stress.js`). The score is the maker's idea, not a diagnosis  
- The pages show only what was counted. They never name a disease; that is for people to say  
- How the band itself is operated, what it shows and how well it measures are its maker's  
- There is no list of supported bands. What we know: it worked with one HUAWEI Band 11 on 2026-12-24. Whether to support another band is for the user (the clinic) to decide, and so is changing the program for it  
- One page for each kind of user of the phone: band.html for the patient, band_dev.html for whoever changes this program (it shows the talk with the band, and sends nothing). They share only the talk itself, `web/link.js`  
- To go on from here: "測った値をファイルに出す" on band_dev.html gives a JSON file to use anywhere. For its form, see `web/records.js`  

## Delivery  

- The clinic's PC (clinic.html) makes a secret key that never leaves it (X25519), and shows a QR code with the public key and a proof for writing; the patient's phone (band.html) reads it, reads the band over Bluetooth, and puts encrypted records in a box on the server (server/)  
- Two purposes, two pairs of keys: the one who reads (the clinic) holds the key that opens; the one who decides (the patient's phone) holds the key that signs (ECDSA). The clinic keeps each patient's public half  
- The patient's will arrives signed: from when, until when. Ending works forward only; what had arrived stays on the clinic's PC  
- The server knows a box number, a proof for writing, and sealed bytes: neither key, no name, no value. This holds only as long as the pages it serves are the right ones  
- Nothing measured before the patient pressed "send" is read from the band or sent  
- Either side can end it. An ended box is erased and never used again; so is a box not written to for 60 days  
- To set up: `tools/vital_box_setup.sh <ssh_host>`, then `tools/vital_server_setup.sh <ssh_host> <domain>`  
- To test: `tests/box_chrome.sh 8932` (in real Chrome, from registration to the end)  

## System  

```  
Input: heart rate from a HUAWEI Band 11 (the standard Bluetooth Heart Rate Service 0x180D)  
       or a Gadgetbridge export (SQLite)  
Functions: web/live.html (live) / tools/ (record extraction, anomaly detection, page building)  
Output: a graph flowing in Chrome on a smartphone, and an alert when the value leaves the band  
```  

- Live heart rate is handled only inside the smartphone. Only while the patient chooses to show it does it go to the clinic, encrypted ("Policy" above)  
- Nothing goes through the manufacturer's app or cloud (Gadgetbridge uses No-vendor pair; live mode uses the band's "HR Data Broadcasts")  

## Usage  

Live: open https://vital.jibundev.starship.jp/live.html in Chrome on Android.  
Turn on "Settings > HR Data Broadcasts" on the band, then tap "Connect to band".  
Without a band, choose a sample person from the list in `web/clinic.html`.  
Change the range of the band via the URL: `live.html?low=45&high=120`  

Records (from a Gadgetbridge export):  

```  
tools/vital_sample_fake.sh _fake/Gadgetbridge 7 1          # fictitious DB (same tables as the real one)  
tools/vital_bundle_build.sh _fake/Gadgetbridge > _fake/data.json   # JSON for 4 screens  
tools/vital_sample_extract.sh _fake/Gadgetbridge 24 tsv > _fake/samples.tsv  
tools/vital_alert_check.sh 45 120 5 < _fake/samples.tsv     # outside the band for 5 minutes or more  
tools/vital_page_build.sh 'Vital (demo)' 45 120 < _fake/samples.tsv > _site/index.html  
```  

Put the pages on a server: `tools/vital_server_setup.sh jibundev-vital vital.jibundev.starship.jp`  

## Tools  

| Tool | What it does |  
|---|---|  
| web/live.html | 5 screens (Now, Last night, 1 day, 1 week, Chart paper). Chart paper lays out 7 days along a single vertical time axis, and all values are read at the center line. Now receives the heart rate from the band every second, shows it as a flowing graph, and alerts you when it stays outside the band for 10 seconds. The other screens draw the records read from the band. Tapping a secondary number makes it the main graph |  
| web/index.html | Sends whoever typed only the name of the server on to the screen for doctors and nurses |
| web/clinic.html, clinic.js | The screen for doctors and nurses: a list of people (who to look at first on top), a click opens that person's records; 30 days, memo, print. Real and sample people; a sample always carries a tag. **Only the browser holds the table of who wears which band; it is never sent to the server** |  
| tools/vital_sample_fake.sh | Creates a fictitious DB with the same tables as Gadgetbridge (HUAWEI_ACTIVITY_SAMPLE, sleep, stress, skin temperature) |
| tools/vital_bundle_build.sh | Combines the data for 4 screens (sleep, 24 hours, 7 days) from the DB into a single JSON |  
| tools/vital_sample_extract.sh | Extracts heart rate, SpO2, and steps from the DB minute by minute (tsv / json) |  
| tools/vital_alert_check.sh | Picks out the intervals where the heart rate stayed outside the band |  
| tools/vital_page_build.sh | Creates a page with a graph of the records (a single page with no scripts or external files) |  
| tools/vital_server_setup.sh | Puts web/ on a server and serves it over https with Caddy (idempotent). |  
| tools/vital_tests_run.sh | Runs every test (the Node ones at the same time, the whole way in real Chrome by itself) |  
| tools/vital_web_deploy.sh | Puts only the changed files of web/ on the server. Waits for "yes", keeps a copy of the old ones, then compares every file as served |  
| tools/vital_app_handover.sh | Builds the Android app (a trial so far), waits for "yes", and puts it in a folder that the phone can see |  
| tools/vital_map_build.sh | Draws the map of the whole and of who is responsible for what (SVG). The list of parts is read from the implementation |  

## License  

AGPL-3.0 (`LICENSE`). Use it, change it, make money with it. If you hand out a changed version, or let people use it over a network, show them its source on the same terms.  
How to talk with the band (`web/huawei.js`, `web/hichain.js`, `web/link.js`, `web/records.js`, `web/stress.js`) was written by reading the source of [Gadgetbridge](https://codeberg.org/Freeyourgadget/Gadgetbridge) (AGPL-3.0).  
