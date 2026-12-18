# JNS outreach sender

Sends the outreach emails one person at a time from info@jnsnexion.com.my through the Gmail API. It never sends a bulk email. **By default it sends nothing**: it writes previews you can open in Apple Mail.

## What it does

- **Email 1** goes to new makers, highest score first, as a new thread.
- **Emails 2 to 4** go on days 4, 9 and 16, as replies in the email 1 thread. Each one is sent only if nobody has replied.
- Makers you emailed by hand before this script (`status` = `contacted`) start at email 2. That email goes as a new email, because your first one isn't in this mailbox.
- **Email 5** is personal, after a showroom visit. Send it by hand from Gmail.
- **Daily cap:** 5 a day to start (set in `config.py`). Raise it to 10 in week 2 and 20 after that.
- **Send window:** sends only Tue to Thu, 9:30 to 11:30 am Malaysia time, with a random 3 to 8 minute gap between emails.
- **Personal first line:** email 1 is not sent to a maker until you've written a `first_line` for them.
- **Placeholders:** any `[Placeholder]` left in an email blocks that email.
- **Images:** the logo and GIF are attached inline, so nothing needs hosting.
- **Unsubscribe:** every email carries a `List-Unsubscribe` header, so Gmail shows an Unsubscribe link. The emails' own "Reply with unsubscribe" line is still there too.

## One-time setup (on your Mac)

1. Check you have Python 3.9 or newer: `python3 --version`. macOS asks to install the developer tools the first time; say yes.
2. Copy this `sender` folder into the folder that holds the email templates, GIFs and `prospect-emails.csv`. That's the `outreach-email` folder.
3. Put the Desktop client JSON you downloaded from Google Cloud in this folder and name it **`credentials.json`**.
4. In Terminal, in this folder:

   ```
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   python3 send.py login
   ```

   A browser opens. Sign in with your **jnsnexion.com.my** account and allow access. It saves `token.json`.

   It then checks that info@ is a send-as address on that account.

`credentials.json` and `token.json` give access to the mailbox. Never share them, upload them or put them in git.

## The prospect list

`prospect-emails.csv` needs these extra columns (empty is fine):

| column         | what goes in it                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| `status`       | empty = not contacted yet. `contacted` = you sent email 1 by hand. `bounced` or `do-not-contact` = never email. |
| `contacted_on` | for `contacted` rows: the day you sent email 1, as `2026-11-12`                                                 |
| `first_name`   | the person's first name, if you know it. Otherwise the email says "Hi there".                                   |
| `first_line`   | one sentence about their shop, e.g. "I saw your new Balakong showroom on Facebook." Required for email 1.       |

## Every send day

```
source .venv/bin/activate          # once per Terminal window
python3 send.py check              # 1. read replies, bounces and unsubscribes first
python3 send.py                    # 2. preview: lists who is due, writes .eml files into out/
python3 send.py --test you@gmail.com   # 3. optional: send today's emails to yourself only
python3 send.py --send             # 4. really send
```

Leave Terminal open while it sends: with the gaps, 5 emails take about 25 minutes.

Each send is recorded in `state.json` (the script's memory, so don't edit it) and `sent-log.csv`, which you can read. Copy the stages into the pipeline tracker.

`check` marks a maker as:

- **Replied:** the sequence stops for them. Answer them yourself.
- **Bounced** or **unsubscribed:** they're added to `suppression.txt` and are never emailed again.

To stop someone by hand, add their address on a new line in `suppression.txt`.

Optional: create a Google Sheet with a tab called `Log`, then run with `OUTREACH_SHEET_ID=<the id from its URL>`. Every send is then appended to that sheet as well.

## Other flags

- `--limit 2` sends at most 2 today.
- `--ignore-window` sends outside Tue to Thu, 9:30 to 11:30.
- `--verbose` lists everyone who is skipped and why.
