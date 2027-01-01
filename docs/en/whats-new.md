# What's new

The changes photographers and clients notice first, one release at a time.
The full technical list, including upgrade and operations notes, stays in the
[changelog](https://github.com/soerennb/nextcloud-proofing_gallery/blob/main/CHANGELOG.md).

After an update, the Studio shows the highlights of the new release once. You
can turn this off in the dialog itself or under **Studio settings → Updates**.

## 0.17

- **Decide on what was submitted.** An approval or change request belongs to
  exactly the selection the client sent. Drafts, requested changes and late
  submissions are shown separately.
- **From the note to the spot.** Click a numbered note in the client comments to
  open its conversation at the marked spot in the photo.
- **Download or send, one selection.** Clients choose photos once, then download
  them, send them, or both. If sending fails, the message is next to the button.
- **Send directly instead of saving first.** In a review round, one step sends
  exactly the photos shown. A saved draft clearly says that it has not been sent,
  and after a change request clients continue with their previous selection.
- **Uploads that lose nothing.** If the connection drops, guests see which photos
  are missing and send only those again.
- **Collect photos right away.** An upload gallery can be published while it is
  still empty. Guests add the first photos.

## 0.16

- **Finish pin conversations.** Resolve closes a finished conversation without
  deleting its messages or changing a decision. The history stays under
  Resolved, and Restore brings back the same pin and number.
- **Comments beside the photo.** In collaboration galleries with comments,
  opening an image under Photos or in a collection shows its comments and
  marked spots next to it.
- **See where comments are waiting.** Badges count comments on images and
  commented images in folders. A highlighted badge means there is something
  you have not read yet.

## 0.15

- **Duplicate a gallery.** Duplicate… starts a new draft with the same source,
  settings and design, without copying client feedback.
- **The QR code where you need it.** Open the client link's QR code from the
  gallery list or the overview and download it as PNG or SVG.
- **Client results.** The former Review tab gathers review rounds, selections
  and comments, and names selections after the guest who sent them.
- **Personal event links on request.** Invited guests can have their personal
  link sent again from the event's main link.
- **Sharp from the first visit.** After publishing, the overview shows how far
  the previews for guests are prepared.

## 0.14

### In the Studio

- **A calmer gallery workspace.** Every gallery has at most six tabs:
  Overview, Photos, Design, Share, Review when it applies, and Settings.
  Culling opens from Photos, and old bookmarks still lead to the right place.
- **Design with a live preview.** The Design tab shows the real client
  gallery beside its controls, including a phone frame at true size. Client
  order, grouping and hidden photos moved to Photos, the watermark to Share.
- **Client feedback while culling.** Likes, choices and comments mark the
  filmstrip and the focused photo. The Client filter narrows the whole gallery
  to what clients reacted to.
- **Read what clients wrote.** Review lists client comments by photo, the
  culling loupe opens the comments of the focused photo, and the activity feed
  names the photo and what happened.
- **Share links at a glance.** Each link shows its password, expiry,
  downloads and uploads; copy, QR code, email and revoke sit in one menu.
- **Follows your Nextcloud.** The Studio uses your instance colour, dark mode
  and high contrast, and confirmations use Nextcloud dialogs that name the
  consequence. Archiving acts at once and offers Undo.

### In the client gallery

- **An editorial first impression.** Clients open onto a full-screen cover
  with the title on the photograph, square tiles and larger tiles on phones.
- **One clear gesture.** Galleries that collect a selection offer Choose,
  all others the heart. File names and colour labels no longer appear.
- **Clients always know where they stand.** The gallery shows the deadline,
  whether the selection was sent, changes were requested or it was approved,
  and offers one large download once the gallery is complete.
- **Selections survive.** An unsent selection is kept after a reload, and
  cancelling offers Undo instead of discarding it.
- **Event guests see only their own hearts**, and folders without visible
  photos stay hidden.

Read the [user guide](https://soerennb.github.io/nextcloud-proofing_gallery/en/user-guide/)
for the complete workflow.
