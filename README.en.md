# vital  

Turns the heart rate from a wristband into a graph that flows before your eyes.  
One of the "working product samples" made with JibunDev (a demo, not a medical device).  

## System  

```  
Input: heart rate from a HUAWEI Band 11 (the standard Bluetooth Heart Rate Service 0x180D)  
       or a Gadgetbridge export (SQLite)  
Functions: web/live.html (live) / tools/ (record extraction, anomaly detection, page building)  
Output: a graph flowing in Chrome on a smartphone, and an alert when the value leaves the band  
```  

- Live heart rate is handled only inside the smartphone. The server only delivers the pages and never receives the heart rate  
- Nothing goes through the manufacturer's app or cloud (Gadgetbridge uses No-vendor pair; live mode uses the band's "HR Data Broadcasts")  

## Usage  

Live: open https://vital.jibundev.starship.jp/live.html in Chrome on Android.  
Turn on "Settings > HR Data Broadcasts" on the band, then tap "Connect to band".  
If you don't have a band, "Demo" plays a fictitious heart rate.  
Change the range of the band via the URL: `live.html?low=45&high=120`  

Records (from a Gadgetbridge export):  

```  
tools/vital_sample_fake.sh _fake/Gadgetbridge 7 1          # fictitious DB (same tables as the real one)  
tools/vital_bundle_build.sh _fake/Gadgetbridge > web/_data.json   # JSON for 4 screens  
tools/vital_sample_extract.sh _fake/Gadgetbridge 24 tsv > _fake/samples.tsv  
tools/vital_alert_check.sh 45 120 5 < _fake/samples.tsv     # outside the band for 5 minutes or more  
tools/vital_page_build.sh 'Vital (demo)' 45 120 < _fake/samples.tsv > _site/index.html  
```  

Put the pages on a server: `tools/vital_server_setup.sh jibundev-vital vital.jibundev.starship.jp`  

## Tools  

| Tool | What it does |  
|---|---|  
| web/live.html | 5 screens (Now, Last night, 1 day, 1 week, Chart paper). Chart paper lays out 7 days along a single vertical time axis, and all values are read at the center line. Now receives the heart rate from the band every second, shows it as a flowing graph, and alerts you when it stays outside the band for 10 seconds. The other screens draw web/_data.json. Tapping a secondary number makes it the main graph |  
| tools/vital_sample_fake.sh | Creates a fictitious DB with the same tables as Gadgetbridge (HUAWEI_ACTIVITY_SAMPLE, sleep, stress, skin temperature) |
| tools/vital_bundle_build.sh | Combines the data for 4 screens (sleep, 24 hours, 7 days) from the DB into a single JSON |  
| tools/vital_sample_extract.sh | Extracts heart rate, SpO2, and steps from the DB minute by minute (tsv / json) |  
| tools/vital_alert_check.sh | Picks out the intervals where the heart rate stayed outside the band |  
| tools/vital_page_build.sh | Creates a page with a graph of the records (a single page with no scripts or external files) |  
| tools/vital_server_setup.sh | Puts web/ on a server and serves it over https with Caddy (idempotent) |
