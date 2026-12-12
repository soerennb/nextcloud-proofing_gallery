# Running a photo booth event

This guide takes a photo booth event from preparation to clean-up. The
[photo booth integration](kiosk-integration.md) reference describes the API that
the kiosk software calls; this page describes what the people running the event
do.

## What you need

- A Nextcloud account for the booth, ideally a dedicated one, that may create
  galleries and public links and has a writable folder for events.
- An **app password** for that account: in Nextcloud, open **Personal settings
  → Security → Devices & sessions**, enter a name such as "Photo booth" and
  choose **Create new app password**. Enter account name and app password in the
  kiosk software, never the account's login password.
- Kiosk software that speaks the photo booth API, reachable Nextcloud over
  HTTPS, and a working external URL in Nextcloud (`overwrite.cli.url` and proxy
  settings), because QR codes point to that address.
- For cameras that upload directly: an administrator turns on **Allow uploads
  directly from cameras** under **Administration settings → Additional settings →
  Proofing Gallery → Limits and sharing**.

## Before the event

1. In the Studio choose **New gallery → Photo booth**. Enter the event title,
   choose the parent folder and design, and set a gallery password or expiry
   date under **Access settings** if guests should need one.
2. Choose **Create and publish**. The gallery is public at once and shows a
   waiting screen until the first photo arrives.
3. **Copy configuration** or **Download configuration** and load it into the
   kiosk software. The file contains the gallery and upload addresses but no
   passwords.
4. Upload one test photo from the kiosk. Open **Gallery settings → Share →
   Kiosk & Live Push**: **Connection** shows **Ready for uploads**, and **Last
   upload** changes from **No photos yet** to the time of the test photo. Scan the photo's QR code with a phone
   and check that it opens the photo; delete the test photo in Nextcloud Files
   afterwards.
5. Print or display the gallery's QR code from the same panel for guests who
   want to browse all photos.

Kiosk software that supports photo links before the upload prints the photo's
QR code immediately, even while offline. A guest who scans it early sees a
waiting notice and the photo opens by itself once it has arrived.

## Camera uploads (Live Push)

A camera or tethering tool that can send HTTPS `PUT` requests uploads straight
into the gallery. Under **Kiosk & Live Push → Camera uploads**, enter a
**Camera name** and optionally a **Destination subfolder**, then choose **Create
camera access**. The access token is shown only once: copy it with **Copy
camera setup** and enter it in the camera tool. The token can only upload into
this gallery; it cannot list, download or delete anything. Create one access
per camera so you can disconnect each one on its own. **Technical details**
shows the upload address and protocol for whoever configures the camera, and
the [administrator guide](admin-guide.md#live-push) describes the protocol in
full.

## During the event

- The gallery refreshes every five seconds on screens that show it; new photos
  normally appear within ten seconds. While the booth is live, the client page
  opens on the newest photos with a **Live** badge instead of a full-screen
  title image.
- **Kiosk & Live Push** shows when the kiosk last uploaded. If uploads stop,
  check the kiosk's network connection and its upload queue first. Kiosk
  software with an offline queue keeps photos and sends them once it is online
  again.
- To remove an unwanted photo, delete it in Nextcloud Files; it disappears from
  the gallery on the next refresh.
- If a camera token leaks, choose **Disconnect camera** or create a new access
  token; uploads with the old token stop immediately.

## After the event

1. Disconnect cameras that are no longer needed and revoke the booth's app
   password in **Personal settings → Security** if the booth account is not
   used again soon.
2. Leave the gallery published as long as guests should be able to download
   their photos. An expiry date ends access automatically.
3. Archive the gallery afterwards: its public links stop working, and the files
   stay in the Nextcloud folder.
4. When you no longer need the gallery, choose **Delete permanently…** in the
   archive, optionally together with the event folder. See
   [Delete a gallery permanently](user-guide.md#delete-a-gallery-permanently).
   For the next event, use a new gallery: the kiosk software then also uses a
   new event ID.
