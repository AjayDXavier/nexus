# Nexus 0.3 · local verification

Run date · 27 December 2026  
Environment · Windows, Node.js 26.4, Chrome and Edge  
Test data · disposable accounts and databases

## Results

| Check | Observed result |
| --- | --- |
| Browser workflows | Passed in Chrome and Edge using separate sessions at desktop and phone-sized widths. Covered tasks, live documents, channels, notifications, private workspaces, permissions, practice setup, file preview, calendars, search and conflict recovery. |
| Event stream | All 120 messages arrived over 1,193 seconds. Median time from sending to reading the refreshed state was 20 ms. The maximum was 28 ms. |
| Concurrent writers | Three clients each inserted text at the same position for 101 rounds. All 303 edits survived, all 606 peer deliveries were observed, and SQLite agreed with each client after every round. The reopened document matched. |
| Larger workspace | A fixture added 1,600 messages with reactions, 250 tasks with comments, 40 docs and 20 files. The current state was roughly 682 KB of JSON, about 24 KB compressed. Chat displayed 80 recent messages and found the oldest through search. |
| Data recovery | A version-one fixture migrated with the account, document version and uploaded bytes intact. An online backup restored into a separate folder. Restart tests recovered a form draft and a live document after signing back in. |
| Access | A second account was denied private content without membership. Viewers could read and download. Changes, comments, deletion and self-promotion were rejected. Changing an editor to a viewer closed the live editor. |
| Layout and accessibility | Selected pages passed automated axe checks. Forty-five viewport and view combinations passed horizontal overflow checks from 320 to 1,366 pixels wide. |
| Packaging | A clean installation from the source archive built the app and passed the local verification suite. The extracted portable app started using Start.cmd. The packaged server also passed a browser test covering account creation, lab setup and live editing. |

## Reproduce the checks

Run these in PowerShell from the source directory after installing the dependencies. The two longer commands are separate from the regular suite.

```powershell
npm.cmd run verify
node soak.test.mjs 120 10000
node collaboration.test.mjs 101 6000
```

The regular browser suite runs Chrome. The Edge run used the same browser test with Playwright's channel switched to msedge. The long tests were run during development. Shorter collaboration checks also run in the regular suite.

## What these numbers mean

All traffic stayed on one computer. The data was synthetic and repetitive, which helps compression. These measurements do not predict internet latency or production capacity. The phone-sized tests used resized desktop browsers. Automated accessibility checks cover only part of an accessibility review.

The hosted GitHub workflow has not run. There is no public deployment. No external accounts were created or messages sent.

