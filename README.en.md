# vital  

Turns the heart rate from a wrist band into a graph that flows before your eyes.  
One of the "working product samples" made with JibunDev (a demo, not a medical device).  

## System  

```  
Input: Heart rate from HUAWEI Band 11 (the standard Bluetooth Heart Rate Service 0x180D)  
       or a Gadgetbridge export (SQLite)  
Functions: web/live.html (live) / tools/ (record extraction, anomaly detection, page building)  
Output: A flowing graph in Chrome on a smartphone, and an alert when the heart rate leaves the range  
```  

- Live heart rate is handled only inside the smartphone. The server only delivers the page and does not receive the heart rate  
- Nothing goes through the manufacturer's app or cloud (No-vendor pair for Gadgetbridge; the band's "HR Data Broadcasts" for live)  

## Usage  

Live: Open https://vital.jibundev.starship.jp/live.html in Chrome on Android.  
Turn on "Settings > HR Data Broadcasts" on the band, then tap "バンドにつなぐ" (Connect to band).  
Without a band, "デモ" (Demo) plays a fictitious heart rate.  
Change the range via the URL: `live.html?low=45&high=120`  

Records (from a Gadgetbridge export):  

```  
tools/vital_sample_fake.sh _fake/Gadgetbridge 7 1          # Fictitious DB (same tables as the real one)  
tools/vital_bundle_build.sh _fake/Gadgetbridge > web/_data.json   # JSON for the 4 screens  
tools/vital_sample_extract.sh _fake/Gadgetbridge 24 tsv > _fake/samples.tsv  
tools/vital_alert_check.sh 45 120 5 < _fake/samples.tsv     # Outside the range for 5 minutes or more  
tools/vital_page_build.sh 'バイタル（デモ）' 45 120 < _fake/samples.tsv > _site/index.html  
```  

Put the page on a server: `tools/vital_server_setup.sh jibundev-vital vital.jibundev.starship.jp`  

## Tools  

| Tool | What it does |  
|---|---|  
| web/live.html | 4 screens (now, last night, 1 day, 1 week). "Now" receives the heart rate from the band every second, shows it as a flowing graph, and alerts you when it stays outside the range for 10 seconds. The others draw web/_data.json. Tapping a supporting number turns it into the main graph |  
| tools/vital_sample_fake.sh | Creates a fictitious DB with the same tables as Gadgetbridge (HUAWEI_ACTIVITY_SAMPLE, sleep, stress, skin temperature) |
| tools/vital_bundle_build.sh | Combines the data for the 4 screens (sleep, 24 hours, 7 days) from the DB into a single JSON |  
| tools/vital_sample_extract.sh | Extracts heart rate, SpO2, and step count per minute from the DB (tsv / json) |  
| tools/vital_alert_check.sh | Picks out periods where the heart rate stayed outside the range |  
| tools/vital_page_build.sh | Builds a page with a graph of the records (a single page with no scripts or external files) |  
| tools/vital_server_setup.sh | Puts web/ on a server and serves it over https with Caddy (idempotent) |
