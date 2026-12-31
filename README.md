<!-- workshop -->
<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/kumi-studio-dark.png">
  <img src="docs/kumi-studio-light.png" alt="Kumi Studio" width="320">
</picture>

<br>

**A free video editor for Windows. Edit alone, or side by side with an AI.**

Cut, title, color and mix a video by hand. If you use Claude Code or Codex, it can work in the<br>
same project with you: circle what you want changed, and every change it makes is one Undo away.

<a href="../../releases/latest/download/Kumi.Studio.0.1.15.Windows.zip"><img src="docs/download-button.svg" alt="Download for Windows: version 0.1.15, 642 MB, for Windows 10 and 11" width="360"></a>

The button is a zip: unzip it and start. Would you rather have it installed, with the Start menu?<br>
[The setup program](../../releases/latest/download/Kumi.Studio.0.1.15.Setup.exe) (641 MB) is the same editor.

[What is in it](#what-is-in-it) · [The guide](#open-it) · [Build it from the source](#building-it-from-the-source) · [Free software (GPL 3)](#free-software-what-you-may-do-with-it)

</div>

<br>

<p align="center">
  <img src="docs/editor.png" alt="Kumi Studio with a short film called Over the hills open: three landscape shots with dissolves between them on the timeline, two titles above them, music under them, the title showing over a sunset in the program window, the project's files on the left, and on the right the AI panel, where an AI has answered a note by moving one shot." width="100%">
</p>

<br>

## What is in it

<table>
<tr><td><b>Editing</b></td><td>A timeline with as many tracks as you need. Split, trim, ripple, roll, slip and slide; a source monitor with insert and overwrite; markers; sequences inside sequences; a film that came as one file cut into its shots in one step; a version history you can go back in.</td></tr>
<tr><td><b>Titles and graphics</b></td><td>Titles with styles you can save, twelve animated title presets, shapes and gradients, keyframes with a curves panel, masks you can draw and move.</td></tr>
<tr><td><b>Planning a shot</b></td><td>3D shots: a small scene with a camera and stand-ins in flat colors, to work out the angle, the lens and who moves where before a shot is filmed or generated. Its export is the clip you hand to a video model as the reference.</td></tr>
<tr><td><b>Color</b></td><td>From brightness and contrast to color wheels, LUT files (<code>.cube</code>), blur and sharpen, adjustment layers, and a whole look for the video in one step.</td></tr>
<tr><td><b>Sound</b></td><td>Volume in decibels, a mixer with EQ and a compressor on every track, music that ducks under speech, noise reduction, and loudness measured the way it will export.</td></tr>
<tr><td><b>Words</b></td><td>Captions and a transcript made from the speech, on your own computer. Cut the video by cutting the words, and save the captions as a <code>.srt</code> file.</td></tr>
<tr><td><b>Fixes</b></td><td>Stabilize a shaky shot, play a clip backwards, ramp its speed, freeze a frame, and edit heavy footage on lighter copies.</td></tr>
<tr><td><b>Export</b></td><td>MP4 (H.264 or H.265), ProRes, or the sound alone, with presets for Reels, TikTok, Shorts and feeds; several files in one go; made by your graphics card when it has one. The cut can also go on to Premiere Pro or DaVinci Resolve as a file.</td></tr>
<tr><td><b>With an AI, if you want one</b></td><td>Claude Code, a chat in the Claude desktop app, or Codex works in the open project through the editor's own tools. It sees the frames you see and reads the notes you circle on the picture, and what it changes shows up in your timeline as steps you can undo. An edit it made by itself in a chat comes into the editor with its effects as clips of their own. The regular ChatGPT chat cannot be connected: with a ChatGPT plan, use Codex. Without an AI, nothing is missing: every button works by hand.</td></tr>
</table>

**No account and no sign-in.** It runs on Windows 10 and 11 (64-bit), and comes two ways:

- **The zip** (the button above): unzip it anywhere and double-click `Kumi Studio.exe`. Nothing
  gets installed, and the folder can live on a USB drive.
- **The setup program**: installs the editor for your Windows user (no administrator needed),
  puts it in the Start menu, and makes a double-click on a project file open it. Windows'
  own "Installed apps" takes it off again.

Neither is signed, so the first time Windows shows a blue "Windows protected your PC" box: click
**More info**, then **Run anyway**. For the setup program your browser may also hold the
download back as "not commonly downloaded" and ask whether to keep it; it does not do that for
the zip. After **Run anyway** it can take up to a minute before the setup window appears,
while Windows checks the file: it has not stopped. If, with the zip, a smaller window asks on every start whether you want to run the
file, untick **Always ask before opening this file** once and click **Run**. The editor itself
sends nothing anywhere; an AI is only ever one you started yourself.

The rest of this page is the guide. A copy of it comes with the download and is written for the
download: where the two differ (how to start the editor, how to connect a chat), go by that copy.
<!-- /workshop -->
<!-- packaged
# Kumi Studio

A desktop video editor. It is complete by itself; Claude Code or Codex can help with the editing
if you use one. Runs fully offline: no account, no sign-in.
-->

## Open it

<!-- workshop -->
From the download: double-click **Kumi Studio.exe** in the folder you unzipped. Nothing gets
installed. (If you used the setup program instead: the Start menu, **Kumi Studio**.)

From the source (see [Building it from the source](#building-it-from-the-source)): double-click
**Start Kumi Studio.cmd**.
<!-- /workshop -->
<!-- packaged
Double-click **Kumi Studio.exe**, in the folder this guide came in. Nothing gets installed.
`READ ME FIRST.txt` next to it says what is in the folder and where the editor keeps things.

If the setup program put the editor on this PC: the Start menu, **Kumi Studio**. `READ ME.txt`
next to this guide's folder says where an installed copy keeps things.
-->

### The start screen

The editor opens on a start screen with three ways to begin:

- **New project**: an empty timeline. Drop your video in and cut.
- **Open a project…**: a project file (it ends in `.vedit`) from this computer or a drive.
- **Pair with an AI**: optional. It says whether Claude Code or Codex is on this computer and
  how notes reach it. Everything in the editor works by hand without one.

Beside them is **Recent projects**: the projects you opened or saved lately, the newest first,
each with the name of its folder (hold the mouse over one for the whole path). Click one to open
it. A project whose file was moved, renamed or sits on a drive that is not connected says **not
found**; **×** takes a project off the list (the file itself is never touched). The list is kept
on this computer only: it does not travel with the editor's folder.

**Opening a project with a double-click.** Windows does not know by itself that a `.vedit` file
belongs to the editor. The first time, the start screen asks **Open projects with a
double-click?** Say yes and a double-click on a project file starts the editor with that
project (or hands it to the editor that is already open), and project files wear the editor's
star. It is set for your Windows user only and needs no administrator. **Help** (F1) has the
same under **Project files in Windows**, with a button to take it away again. The editor's
folder can sit anywhere: after you move it, the next start puts the entry right. (The setup
program does the same while it installs. If you once chose another program for these files by
hand in Windows, Windows keeps to that: right-click a project, **Open with**, **Choose another
app**, pick Kumi Studio and tick **Always**.)

**Esc** or **Close** goes straight to the editor. Untick **Show this when the editor starts** if
you would rather begin on an empty project every time. To see the start screen or the recent
projects later, **right-click Open…** in the top bar.

## Basics

| Do this | How |
| --- | --- |
| Bring in footage | Drag files onto Media, click Import…, or double-click an empty part of the Media list |
| Put a clip on the timeline | Drag it onto a track. Only the track you drop it on gives way: its other half (the sound of a video, the picture when you drop on a sound track) goes where there is room, so nothing else is replaced. Or double-click it to open it in the Source monitor, mark the part you want, and press Insert |
| Play / pause | Space |
| Cut at the playhead | S (or Ctrl+K) |
| Delete / delete and close the gap (ripple delete) | Delete / Shift+Delete |
| Cut picked words out (Transcript tab) | Delete |
| Cross dissolve on the cut | Ctrl+D |
| Link / unlink picture and sound | Ctrl+L |
| Select one clip without its linked partner | Alt+click |
| Move a clip | Drag it (snaps to edges and the playhead; hold Alt to stop snapping) |
| Select a long run of clips | Drag a box from an empty part of the timeline. Keep dragging to the end of the view: the timeline scrolls along and the box goes on, so one drag can reach from the middle of an edit to its end. The playhead and a dragged clip do the same |
| Trim | Drag a clip's left or right edge |
| Frame by frame | ← / → (Shift = 10 frames) |
| Jump between cuts | ↑ / ↓ |
| Zoom the timeline | The **−**, slider, **+** and **Fit** at the right, just above the timeline. Or Ctrl + mouse wheel (on a trackpad: two fingers up or down with Ctrl held), or the + / − keys, or \ to fit |
| Change size / frame rate | Sequence… (9:16, 16:9, 4:5, 1:1 presets) |
| Render | Export… (pick a preset: Reels, YouTube, your own ...) |

Save the project once to turn on **Live sync**: from then on every edit is saved, and anything
Claude or Codex changes in the project shows up in the app straight away (Ctrl+Z undoes it).

When you press **Save** (or Ctrl+S), the button says **Saved ✓** in green for a moment, and the
line at the bottom of the window names the file and the time. Hold the mouse over Save to see
when the file was last written. A **●** before the file name at the top right means there are
changes that are not in the file yet.

## In and Out (export just one section)

Works like Premiere and DaVinci Resolve.

| Do this | How |
| --- | --- |
| Mark In at the playhead | I, or the **{ In** button |
| Mark Out at the playhead | O, or the **Out }** button (the frame you are on is included) |
| In and Out around clips, in one step | Select the clips and press **/** (or right-click a clip → **In and Out around this clip**). With nothing selected it takes the clip under the playhead |
| Move a marker | Drag it on the ruler |
| Jump to In / Out | Shift+I / Shift+O |
| Clear In, Out, or both | Ctrl+Shift+I, Ctrl+Shift+O, Ctrl+Shift+X (or the ✕ button) |

The range shows as a light blue bar on the ruler, and everything outside it is dimmed.
In **Export…**, choose **In to Out** (picked for you when a range is marked) or **Whole sequence**.

## Selecting clips

Click a clip to select it (Shift or Ctrl-click adds more). To grab several at once, drag a box
across them starting on an empty part of the timeline. Ctrl+A selects everything, Esc clears.

## Text and titles

Press **T** (or the **Text** button) to add a text clip at the playhead. It shows as a pink clip on a
track above your video; drag it or its edges to set when it appears and for how long.

- **Words and look:** the **Clip** tab has the text box, font (every font installed on the PC), size,
  color, bold / italic, alignment, outline, drop shadow, background box and opacity.
- **Position:** drag the text in the picture. It snaps to the centre (hold Alt to stop that). Drag a
  corner to resize. The Clip tab also has Top / Middle / Lower third buttons.
- **Double-click** the text in the picture to jump to the text box.
- New text copies the look of the last text you made, so one video's titles stay consistent.
- The export shows text exactly as the preview does.
- A font that is not installed on another PC falls back to a standard one there.

## If you close without saving

Closing asks whether to save. If you choose **Don't save** on a project that was never saved to a
file, the editor still keeps one copy, and the next start offers it back with **Restore it**. A
project that has not been saved shows **Not saved yet** at the top right and a dot in the window title.

## Versions: going back to how the project was

Undo only reaches back to when you opened the project. **Versions** reach further: the editor
keeps earlier states of every project by itself, so you can go back to how it was an hour ago,
yesterday, or before the AI changed something, even after the editor was closed.

![The Versions window: a list of earlier states by day and time, each with Go back to this](docs/versions.png)

Click **Versions…** at the top (next to Save As).

- **Kept by itself.** A version is kept when the project is opened, about every five minutes
  while it changes, and just before a change the AI made from outside is taken over. You do not
  have to do anything.
- **Keep one on purpose.** Type a name ("before the recut") and click **Keep a version now**. A
  version with a name stays until you delete it. Any version can be given a name later with
  **Name…**.
- **See before you go back.** Click a version and it tells you what going back would change
  ("2 clips removed, markers changed").
- **Go back to this** puts the project the way it was then. It is safe: what you had is kept as
  a version first, and **Ctrl+Z** undoes it.
- **They thin out.** All versions of the last two hours are kept, then one an hour for two days,
  then one a day. Named ones are never cleared away.
- **Where they are.** On this computer, in the editor's own data folder, not next to your
  project or your footage (**Show where they are kept** opens the folder). They do not travel
  with a project on the USB drive: each computer keeps its own.

A project that was never saved to a file has no versions yet: save it once and they start.

## Folders for your media

In the **Media** tab, click **New folder** to make a folder, name it, and drag media onto it.

- **Import straight into a folder:** hover the folder and click **+**, drop files from Explorer onto it,
  or double-click the empty part of the folder.
- **Bring in a whole folder:** drop a folder from Explorer onto the Media tab. It comes in as a
  folder with the same name and all the media inside it.
- **Folder from a selection:** click media to select it (Ctrl+click adds, Shift+click takes a
  run), then click **Folder from …**. Drag a selection onto a folder to move it all at once.
- **Rename:** double-click the folder's name. **Remove:** the × on the folder; its media stays in
  the project. Drag media onto the empty part of the list to take it out of a folder.

Folders only organize the list inside the project. Nothing is moved or renamed on disk.

### Finding a file: the search box

Above the list is a search box (**Ctrl+F** jumps to it from anywhere). Type part of a name and
the list shows only what fits, each with the folder it is in.

![The Media tab searched for "drone": one file, with the folder it is in](docs/media-search.png)

- A **folder's name** finds everything in that folder.
- Plain words work too: **video**, **sound**, **picture**, **sequence**, **offline**, **unused**
  (not on any timeline yet), **used**.
- Several words narrow it down: "drone unused" is the drone shots you have not used yet.
- **Esc** or the × clears the search. What you typed stays while you look at another tab.
- The AI can search the same way ("which clips have I not used yet?").

### Finding the file of a clip that is on the timeline

**Right-click a clip on the timeline → Show in Media.** The Media tab opens with that clip's file
selected: its folder is opened, a search that was hiding it is cleared, the list scrolls to it and
the file lights up for a moment. No more scrolling through the list to find where a shot came
from. (Premiere calls this "Reveal in Project".)

- It works for video, pictures, sound and sequences used as clips. A title, a shape or an
  adjustment layer is drawn by the editor and has no file, so its menu does not offer it.
- The AI can do it too ("show me where that clip comes from").

## Thumbnails and waveforms

Video clips on the timeline show a strip of small pictures and audio clips show their waveform, so
you can see what you are cutting. The Media list shows a small picture of each clip.

They are made in the background the first time a file is used on the timeline (a few seconds per
clip, longer the first time from a network drive) and are remembered after that. They are kept in
the editor's own data folder on this PC, not next to your footage and not in the project, so on
another PC they are simply made again.

## Styles: the look of the whole video in one step

**Styles…** in the top bar opens a window with a card for each style. A style sets five things
together, and you can untick any of them before you use it:

- **Captions**: the caption look (font, size, box, the highlighted word).
- **Titles**: the look of every title (font, colors, outline, shadow, box). A title keeps its words,
  its size and its place.
- **Title animation**: how short titles come in. A title with more words than the animation suits
  keeps what it had.
- **Transitions**: the kind of every transition that is already there. A plain cut stays a plain cut.
- **Color**: one layer named **Style color** over the whole video, above the footage and below your
  titles. Each clip's own color is not touched. Delete that layer to take the color off, drag its end
  when the video gets longer, or change it like any adjustment layer.

Click a card and the window says in words what the style is and what it would change on *this*
video ("2 titles", "no transitions yet"). **Use this style** puts it on in one step; **Ctrl+Z** takes
the whole style off again. Everything a style sets is an ordinary setting afterwards, so change
whatever you like. Titles and transitions on a locked track are left alone.

Ready-made: **Clean talking head**, **Bold shorts**, **Karaoke**, **Documentary**, **Soft vlog**,
**Black & white film**.

**A style of your own.** When a video looks the way you want, type a name next to *Save this video's
look as a style of your own* and press **Save**. It takes the captions, the look most titles have, a
title animation, a transition and the color as they are now, and from then on it is a card like the
others, in every project. Your own styles are kept with the editor (the file
`user/video-styles.json`) and move to another PC with its folder. LUT files are not part of a
style, and neither is the level of the music.

The AI can do the same: "put the Bold shorts style on this", "save this look as My channel".

## Saved styles

A style is everything about a title except its words: font, size, color, outline, box, position,
fades and motion. Captions have styles too.

- **Start a title from a style:** click the small arrow next to **Text** in the toolbar and pick one.
- **Put a style on a title:** select the title and click a style in the **Clip** tab (Title, Lower
  third, Big impact, Label, plus your own). For captions, the styles are in the **Captions** tab.
- **Save your own:** set a title up the way you like, click **Save as my style…** and name it. The
  same button in the Captions tab saves the caption style. Saving under a name that exists replaces it.
- **Remove one:** the small × next to a saved style. Titles that use it keep how they look.
- Saved styles belong to the editor, not to one project, so they are there in every video. They are
  kept in `user/styles.json` inside the editor folder and move to another PC with it.

## Animated titles (motion presets)

Twelve ready-made title animations: **Stomp, Glitch, Split Reveal, Stencil Spray, Word Swap, Counter
Roll, Stack Build, Flip Board, Z-Push, Cube Rotate, Stamp** and **Engraved**.

- **Add one:** click the arrow next to **Text** and pick it under *Animated titles*. It lands at the
  playhead with sample words and plays. Type your own words in the **Clip** tab.
- **Animate a title you already have:** select it and choose a preset under **Motion** in the Clip
  tab. The play button next to the menu plays it from its start.
- **Each preset uses the lines of your text its own way.** The Clip tab says how under the menu.
  For example Word Swap keeps the first line still and swaps through the other lines; Counter Roll
  rolls a number (or the letters of a word when there is no number), with the lines above it as a small
  label; Cube Rotate and Z-Push want two lines.
- **Colors:** the title's own color is the main one; **Accent color** sets the preset's second color.
- **Long text shrinks to fit** the frame instead of running off the edges.
- Fades, position (drag it in the viewer) and saved styles work on animated titles too, and the
  export shows exactly what the preview shows.
- Give an animated title at least 2 seconds; it finishes its move and then holds.

## Captions

Open the **Captions** tab and click **Make captions from the audio**. The editor listens to every
clip on the timeline and writes out each spoken word with its timing. This runs on your PC; nothing
is uploaded.

- **They follow your cuts.** Captions are worked out from the clips, so cutting, moving or deleting
  a clip moves its captions with it. Undo works too.
- **Styles:** Clean, Boxed, Pop, Karaoke and One word. Then adjust size, position, length of each
  caption, color, outline, ALL CAPS, box, and the highlight on the word being spoken.
- **Fix words:** click a caption in the list to jump to it, type the correction, press Enter. Or
  use **Fix a word everywhere** to replace a misheard word or phrase in one go. A caption keeps
  its timing when you rewrite it, even with more or fewer words: the words you did not touch keep
  their own times, and the new ones share the time of the words they replace.
- **Fix timing:** once there are captions, the timeline has a **CC** row above the tracks with every
  caption as a block. Drag a block to slide it earlier or later; drag its left or right edge to
  change when it starts or ends. A caption stops at the captions next to it. Click a block to jump
  to that caption in the list.
- **Split and join:** in the list, Ctrl+Enter splits a caption where the cursor is; the ⤵ button
  joins it with the one after. A caption you changed by hand keeps exactly its words from then on.
- **Names and words to get right:** list product names and jargon (for example "Northside Coffee,
  espresso, B-roll"), then press **Redo**. The speech engine uses the list as a hint.
- **Show captions** turns them off without losing them. The export shows them exactly as the preview does.
  The gold **CC** at the left of the captions' row on the timeline is the same switch: click it to
  hide the captions (it turns grey and says **CC off**, and the row stays, dimmed), click again to
  show them.

### The captions as a file (.srt)

Captions drawn into the picture cannot be switched off by the viewer. YouTube, Facebook and
LinkedIn can also take the captions as a small separate file, which viewers switch on and off
themselves (and which those sites can search). The editor makes that file from the same words.

![The Captions tab: Captions as a file, with the kind of file and Save 7 captions as a file](docs/captions-file.png)

- In the **Captions** tab, under **Captions as a file**, click **Save … captions as a file…**.
- **Kind:** SRT is the usual one (YouTube, Facebook, LinkedIn, Vimeo). WebVTT is for the video
  player of a website. Plain text is only the words, for a description or a post.
- **As in the video** gives the same captions as the ones in the picture, with the timing you
  set. **Longer, for reading** gives whole phrases of up to two lines; the editor picks that by
  itself when your caption style shows only a word or two at a time.
- **In to Out:** with a range marked you can save only that part; its times then count from In,
  so the file fits a video exported from In to Out.
- **With the export:** in the Export window, tick **Also save the captions as a file (.srt) next
  to the video**. It gets the same name as the video. With **Several at once** one file is saved
  for the whole batch.
- The file follows your cuts like the captions do. It can be made with **Show captions** off; if
  you upload the file, switch the captions in the picture off, or viewers see them twice.
- Facebook wants the file's name to end in **.en_US.srt** (rename it before uploading).

The speech engine lives in `tools/whisper` (about 480 MB). It travels with the editor folder, so
captions also work at home with no internet.

## Editing by transcript

Open the **Transcript** tab and click **Transcribe the audio** (if the clips already have captions,
the words are there already). You see everything that is said on the timeline, as text. Cut the
video by editing that text.

- **Cut words out:** drag across words (or click one, then Shift+click another) and press
  **Delete**. The picture and sound under those words are removed on every track and the gap
  closes. The part you picked shows in red on the timeline first, and **Hear it** plays just that
  part. After a cut the playhead sits one second before the join, so Space plays through it.
- **Remove filler words:** one click takes out every "um" and "uh". The box next to the button is
  the list; add your own words or phrases ("you know, basically").
- **Tighten pauses:** shortens every silent pause longer than the time you choose to about a third
  of a second. Pauses are shown as small `··· 0.9s` tags, and you can pick and delete one by hand.
  A tag with a ♪ means no words but there is sound (music, action); Tighten pauses leaves those alone.
- **Find words:** type a word or phrase, Enter jumps from one place it is said to the next.
- **Click any word** to jump the playhead there. The word being spoken is highlighted during playback.
- **Undo** (Ctrl+Z) brings a cut back. Captions, notes and the In/Out range move with the cut.
- **Lock a track** (a music bed, for example) to keep it out of the cuts.

Word times come from the speech engine and are then sharpened with the actual sound, so cuts land
in the quietest spot between two words. They are still approximate in fast speech: if a cut clips
a word, undo and trim the edge on the timeline by a frame or two. The engine also tends to skip a
mumbled "um" it cannot hear clearly; those you cut by hand.

## Place, size and crop

Select a video or picture clip and open the **Clip** tab.

- **Fit** shows the whole picture inside the frame; **Fill** makes it cover the frame with no bars
  (handy for a wide clip in a tall video, or the other way round); **Real size** shows the file
  at its own size, one pixel of it for one pixel of the frame; **Reset** puts it back.
- **Size**, **Left / right**, **Up / down** and **Opacity** sliders, and four **Crop** sliders.
  Double-click a slider to reset it.
- **Click the number beside a slider to type it yourself**: click the 100% next to Size, type
  150 and press Enter. Esc leaves it as it was; a click somewhere else takes it, like Enter. You
  type in what the number shows (percent, seconds, degrees, dB), and you may go past the ends of
  the slider: Size takes up to 1000% though the knob stops at 400%. This works for every slider
  in the editor (color, sound, masks, titles and shapes too).
- **Fold away the groups you are not using.** Every group of settings has a heading with a small
  arrow (Place and size, Fades, Color, Mask ...). Click the heading and its settings fold away;
  click again and they are back. **Alt + click** folds or shows every group of that panel at
  once, so the tab becomes a short list of headings to pick from. Nothing is switched off by
  folding: the settings still work, they are only out of sight. The editor remembers what you
  folded, for every clip and every project on this computer. It works the same in the Sound,
  Captions, LUTs and Help panels. Three groups that are rarely needed at first, **Blend mode**,
  **Mask** and **Stabilize**, start out folded: click their heading to open them.
- **Drag the clip in the picture.** A selected clip has a box around it in the program window
  while the playhead is on it: drag inside the box to move the clip (it snaps to the centre; hold
  Alt to stop that), drag a corner to resize it. Double-clicking a clip in the picture selects
  it. A title lying over the clip is still picked by a click on the title; **Move in picture**
  keeps the box on the clip so that you can drag it there too (a click outside the box ends
  that). Escape puts the box away: it lets go of the clip.

### Footage that is bigger than the sequence

**Size 100% always means "the whole picture fits the frame"**, whatever size the file is. So a 3K
clip (1728 × 3072) in a 1080 × 1920 sequence looks exactly like a 1080 clip would. Nothing is
lost: the editor always works from the original file, and the extra detail is there the moment
you zoom in. A line under the Size slider says how much room you have:

    File 1728 × 3072, frame 1080 × 1920. Shown at 63% of its real size. Sharp up to Size 160%.

- **Sharp up to Size 160%** is how far you can zoom in before the picture is being enlarged. Up to
  there a push-in or a reframe costs no quality. Past it the line turns amber and says
  **Enlarged**: the picture starts to look soft.
- The small **tick on the Size slider** is that point, and **Real size** jumps to it.
- A file smaller than the frame (a 640 × 360 clip in an HD sequence) is enlarged already at
  Size 100%, and the line says so.
- **Changing the sequence's size** (Sequence…) keeps every clip framed as it was; the files are
  not touched. This differs from Premiere, where Scale 100 means the clip's own pixels, so bigger
  footage looks zoomed in until you scale it down. Here it fits first, and **Real size** gives
  you the Premiere placement when you want it.
- The AI knows these numbers too, and should tell you when a zoom you ask for would go past the
  sharp point.

## Exporting: presets for where the video is going

Click **Export…** (or Ctrl+M). At the top, pick a **preset**: what the file is for.

| Preset | What it makes |
|---|---|
| **Match the sequence** | The same size and frame rate as your sequence, high quality. |
| **Reels / TikTok / Shorts (9:16)** | Vertical 1080×1920, at the loudness those apps use. |
| **Instagram / Facebook feed (4:5)** | Portrait 1080×1350. |
| **Square (1:1)** | 1080×1080. |
| **YouTube 1080p / 4K (16:9)** | Landscape 1920×1080 or 3840×2160. |
| **Review copy** | Half size and lighter quality: a small file to send for a quick look. |
| **Master (ProRes)** | A very large near-lossless .mov, to keep or to hand to another editor. |
| **Sound only (WAV / MP3)** | Just the mix. |

A preset is only a starting point. Under it you can change everything:

- **Format:** MP4 (H.264, plays everywhere), MP4 (H.265, about half the size but slower and not
  accepted everywhere), MOV (ProRes), or sound only.
- **Size:** the sequence's own, a common size, or any size you type.
- **Shape:** shown when the export has another shape than your sequence (a vertical video going
  to YouTube, say). **Show all of it (black bars)**, **Fill the frame (crop the edges)**, or
  **Show all of it on a blurred copy**. The small picture on the right shows how the frame at the
  playhead will sit, before you export.
- **Frame rate**, **Quality** and **Loudness**.
- **Made by:** who makes the video file, the **graphics card** or the **processor**. The row is
  only there when the graphics card in your PC can do it (NVIDIA, AMD or Intel): the editor
  tries each one quietly, once, and offers only what really works.
  - **Graphics card:** several times faster, and the file comes out somewhat larger for the same
    quality. On the PC this was measured on, 20 seconds of grainy 1080p took 8 seconds instead
    of 30, and the same as a 4K file 17 seconds instead of 84; the files were about a tenth
    larger. Putting the picture together (titles, colour, effects) is the processor's work
    either way, so a video with many effects gains less.
  - **Processor:** slower, and the smallest file.
  - An MP4 (H.264) is made by the graphics card until you choose otherwise. **H.265 stays with
    the processor** until you choose the card: H.265 is picked for its small files, and a
    graphics card's H.265 can come out a few times larger.
  - If the card cannot finish an export, the processor makes it again by itself, and the
    window says so. ProRes and sound-only files are always made by the processor.
  - What you choose is remembered, for every project.
- **Save as my preset…** keeps your settings under a name, in every project. It shows under
  **My presets**; **Delete preset** removes it.
- The line above the buttons says exactly what will be made, and the window remembers what you
  used last time. Titles, captions and effects are the same in every preset: the finished picture
  is what gets resized.

### Several at once

At the top of the Export window, switch from **One file** to **Several at once** to make the same
video for several places in one go.

- **Tick the presets** you want on the left (Reels, the feed and YouTube 1080p are ticked to
  start with). Your own presets are in the list too, and so are the settings you just set up
  under One file, if you changed any.
- **Folder:** where the files go. It starts as an `Exports` folder next to your project, and is
  made if it is not there yet.
- **File names:** every file starts with this (your project's name), and each preset adds its
  own label: `My video - Reels.mp4`, `My video - Feed 4x5.mp4`, `My video - YouTube 1080p.mp4`.
- The list on the right shows the exact files it will make **before** you start.
- **Made by** (graphics card or processor) is here too, when your PC has the choice.
- **A file that is already there is kept:** the new one gets a number (`My video - Reels (2).mp4`).
  Tick **Replace files with the same name** to write over them instead; the list then says which
  files it will replace.
- **Export N files** makes them one after the other. Each gets a ✓ and a **Show** button when it
  is done. If one fails, the others are still made. **Stop** ends the one being made and skips
  the rest.
- In to Out works here as well: the range applies to every file.
- The AI can do the same: "export this for Reels, the feed and YouTube".

### Carrying on in another editor: Premiere Pro or DaVinci Resolve

This editor does the everyday things. When an edit outgrows it, you can take the cut with you
instead of starting again: **Export**, then **For another editor** at the top of the window.
It saves a small `.xml` file with the cut of the sequence that is open. The window lists what
goes along and what stays here, counted from your own timeline, before you save anything.

- **Premiere Pro:** File > Import, and pick the `.xml` file. You get a sequence with your clips.
- **DaVinci Resolve:** File > Import > Timeline, and pick the `.xml` file.
- **CapCut** cannot open a timeline from another editor. For CapCut, export the video itself.

The file does not hold your footage. It points at the same video, sound and picture files you
used here, so they must be on that computer too. If the other program asks where a file is,
point it to the file; it usually finds the rest in the same folder by itself. On another
computer, take the footage along first (**Package Project** copies it into one folder).

**Goes along:** every cut (which piece of which file sits where, on which track), linked picture
and sound, speed, each clip's volume with its fades and changes over time, where a picture sits
(place, size, turn, how see-through, with their changes over time), cross dissolves, markers
with their names and notes, clips that are turned off.

**Stays here:** titles, shapes and adjustment layers; color, LUTs, blur and sharpen; masks and
blend modes; crop and mirror; stabilizing and noise reduction; the mixer; captions (save those
as an `.srt` file from the Captions tab, both programs import it). A speed that changes along a
clip becomes one even speed that uses the same piece of the file in the same time. A clip that
plays backwards plays forwards there, over the same piece of the file: reverse it again there. A wipe or
push becomes a plain cross dissolve. A freeze frame and a sequence inside another are left out
as an empty stretch.

Two things to know:

- **Your project stays as it is.** Nothing here changes, and the `.xml` file is a one-way trip:
  changes made in the other program do not come back.
- **Sizes in DaVinci Resolve.** If pictures come in larger or smaller than they were here, set
  Project Settings > Image Scaling > Mismatched resolution files to "Center crop with no
  resizing" in Resolve, then import the file again. Premiere needs nothing.

The file is of the kind called "Final Cut Pro 7 XML", which is what both programs read. It was
written to match files that Premiere itself saves, and tried in Premiere Pro 2026: a test
timeline with a dissolve, a clip at double speed, a picture at half size, three kinds of sound
and two markers came in as it was here. It has not been tried in DaVinci Resolve yet. If
something comes in wrong, say which program and what you saw.

## Help: every shortcut in one place

Click **Help** at the top of the right-hand side (next to AI and Sound), or press **F1**. It lists
every keyboard shortcut and mouse trick, grouped, with a box to search it. F1 again goes back.

**The keys are on the buttons too.** Each tool above the timeline and the main buttons (Split,
Text, In, Out, Play, Note, Marker, Snap) show their key in a small box: **Razor** `C`. They follow
your own keys when you change one. Know them already? Untick **Show each button's key on the
button** at the top of Help.

On a computer with no AI set up, the right-hand side opens on Help by itself.

**Changing a shortcut:** in the Help list, click the key next to a command, then press the key you
want. That is all.

- If the key already belongs to another command, it asks before moving it.
- **+** (it shows when you point at a row) gives a command a second key. While it says "Press a
  key…", the **✕** takes that key away and **Esc** cancels.
- **↺** puts one command back to normal. **Reset all** puts everything back.
- The menu at the top has ready-made sets: **Editor default**, and **Closer to Premiere** (N is
  the Roll tool, the note moves to Shift+N, and splitting is Ctrl+K only).
- Your keys are saved with the editor (in its `user` folder, next to your saved styles), so they
  work in every project and travel with the editor on the USB drive.
- The reminder at the bottom of the window and the hints on buttons show your keys, not the old ones.
- **Esc** and **F12** stay as they are, and the mouse tricks (Ctrl-drag, Alt+click) are not keys
  you can move.
- The shortcut tables further down this page list the editor's normal keys.

## Transitions

Put the playhead on a cut and press **Ctrl+D** for a one second cross dissolve, or select the
clip AFTER the cut. Then, in the Clip tab under **Fades**:

- **Transition** is how long it lasts. Double-click the slider to take it off.
- **Kind** picks what it does:

| Kind | What you see |
|---|---|
| **Cross dissolve** | One picture melts into the next. |
| **Dip to black / Dip to white** | Fades down to black (or up to white), then into the next clip. |
| **Wipe** | A line travels across and uncovers the next clip. Four directions; **Soft edge** blends the line. |
| **Push** | The next clip slides in and pushes the old one out. Four directions. |
| **Circle** | Opens from the middle in a soft circle, or closes in from the edges. |
| **Zoom** | The old clip rushes towards you, then gives way to the next one. |

- The sound cross-fades whatever the kind.
- Like a dissolve, a transition uses spare footage past the cut on both clips. If there is not
  enough, it comes out shorter and the Clip tab says how much fits.
- Transitions can follow one another (clip, transition, clip, transition, clip), work on clips
  that are moved, sized, turned or mirrored, and sit under titles on the tracks above.
- The export shows exactly what the preview shows. Zoom is the one to look at before you rely on
  it: it enlarges without smoothing, so it looks blocky for a few frames at its fastest.
- The AI can set them too: "put a soft wipe to the left on every cut".

## Everyday basics: copy and paste, turn and flip, and more

- **Copy, cut, paste:** **Ctrl+C**, **Ctrl+X**, **Ctrl+V** on the selected clips. A paste lands at
  the playhead, each clip on the track it came from, over what is there. **Ctrl+Shift+V** pastes and
  pushes everything after it later instead. A copy survives opening another project, and brings
  its media file along.
- **Drag a copy:** hold **Ctrl** and drag a clip. The clip stays; a copy goes where you drop it.
  (A plain Ctrl+click still adds a clip to the selection.)
- **Turn and flip:** in the Clip tab, **Turn** rotates a video, picture or title around its own
  centre, and can be keyframed like Size and Opacity. **Flip ↔** mirrors it, **Flip ↕** turns it
  upside down, **Turn 90°** gives a quarter turn. The export matches the preview.
- **Turn a clip off:** **Shift+E**, or **Turned off** in the Clip tab. The clip stays on the
  timeline (dimmed, marked "(off)") but is not shown, not heard and not exported. Handy for
  trying a cut without it.
- **Name a clip:** type in **Name** in the Clip tab. Empty goes back to the file's name.
- **Tracks:** **+ V** and **+ A** above the timeline add a video or audio track. An empty track
  shows a **×** on its left when you point at it; a track with clips on it is not removed.
- **Snapping:** the **Snap** button above the timeline (or **Shift+S**) turns it on and off.
  Holding **Alt** still lets go of it for one drag. While a clip or an edge you are dragging is
  snapped, a white line with an arrow at each end marks the exact spot; it goes away when you let go.

## Source monitor: pick the part you want before it goes on the timeline

**Double-click a file in Media** and it opens in the **Source** monitor, next to the Program
monitor. (Dragging a file from Media onto the timeline still places the whole file.)

- **Play it and mark the part you want:** **I** marks In, **O** marks Out. The blue bar under the
  picture shows the marked part. The marks are remembered with the file.
- **Insert** (or the **,** key) puts that part at the playhead and pushes everything after it
  later. **Overwrite** (or **.**) puts it there and replaces what was there.
- **Or drag the picture** from the Source monitor onto the timeline. It overwrites where you drop
  it; hold **Ctrl** to push things later instead. The small **▣** and **♪** handles drag only the
  picture or only the sound.
- **Which tracks it lands on:** click a track's name (V1, A2 ...) on the left of the timeline. The
  boxed names are the tracks Insert and Overwrite use.
- **Which monitor the keys work in:** the one you clicked last (it has a blue line under its
  title). Space, the arrow keys, I / O and J / K / L all go to that monitor.
- **✕** closes the Source monitor.

## Trim tools

The row of tools above the timeline changes what dragging does. Each has a key.

| Tool | Key | What dragging does |
|---|---|---|
| **Select** | V | Moves clips and trims an edge, leaving a gap. Hold **Ctrl** on an edge for a ripple trim. |
| **Ripple trim** | B | Trims an edge and everything after it moves along, so no gap opens. |
| **Roll** | R | Moves the cut between two clips: one gets longer, the other shorter. Nothing else moves. |
| **Slip** | Y | Changes which part of its footage a clip shows. The clip stays where it is. |
| **Slide** | U | Moves a clip between its neighbours, which stretch and shrink to make room. |
| **Razor** | C | Click a clip to cut it there. |

- **Shift+Delete** is ripple delete: the selected clips go and the gap closes. It is a key, not
  a tool: the Ripple trim tool is for dragging edges.
- **Q** removes everything from the cut before the playhead up to the playhead and closes the gap.
  **W** does the same from the playhead to the next cut. These two are the fast way to tighten.
- Every tool stops when a clip runs out of footage, and linked sound follows its picture (hold
  **Alt** for one clip only). The bottom-left corner shows how far you have moved.

## Markers

- **M** puts a marker at the playhead (or click **+ Marker** above the timeline).
- **Click a marker** to name it, give it a color, or delete it. **Drag** it to move it.
- **Shift+M** jumps to the next marker, **Ctrl+Shift+M** to the one before.
- Clips and trims snap to markers, and markers move along when you cut time out or ripple.

## Playing with J, K and L

**L** plays forwards, **K** stops, **J** plays backwards. Press **L** or **J** again to go faster
(2x, 4x, 8x). Backwards shows the picture only, without sound.

## Sound: volume, meters, ducking and loudness

**Where it is:** the right-hand side of the window has three faces: **AI**, **Sound** and **Help**. Click
**Sound** to see the volume, loudness and ducking of the selected clip, and the loudness of the
whole video. (Fades stay in the Clip tab, because a fade works on the picture and the sound.)

- **Volume is in decibels (dB).** 0 dB is the clip as recorded, -6 is half, +6 is double (up to +12).
  Set it with the **Volume** slider on the **Sound** side, or on the timeline:
- **The yellow line on every sound clip is its volume.** Drag it up or down to make the clip louder
  or quieter. **Ctrl+click** the line to add a keyframe, then drag the yellow points to shape the
  volume over time. Dragging between two points moves that stretch. **Alt+click** a point removes
  it. Hold **Shift** for fine steps. The waveform grows and shrinks with it.
- **Meters** sit to the right of the timeline and show how loud the left and right channels are
  while it plays. Speech usually sits around -12 to -6. A red lamp on top means the sound went over
  the ceiling and would distort: lower the volume, then click the meters to clear the lamp.
- **Clips louder than 100% now sound louder in the preview too**, as they will in the export.
- **Ducking (music under a voice):** select the music clip and click **Duck under talking** on the
  Sound side. The music drops while somebody talks on another track and comes back in the pauses.
  It uses the spoken words when the voice has been transcribed (so it follows the actual talking),
  otherwise where the other sound clips are. Then adjust **Drop by**, **Fade** and **Ignore
  pauses**. The drops are ordinary keyframes on the yellow line, so you can drag any of them by
  hand. Click **Update** after you move or cut the voice. **Remove ducking** takes it off.
- **Loudness:** the Sound side shows how loud the selected sound is in LUFS, the measure Instagram,
  TikTok and YouTube use (they aim for about -14). **Match loudness** sets the clip's volume so it
  lands on the loudness you pick, which evens out clips recorded at different levels. It never
  pushes a clip past the ceiling.
- **The whole video:** in the **Export** window, **Measure** tells you how loud the mix is, and
  **Loudness: Bring to -14** exports the video at that loudness with a ceiling so nothing distorts.
  **Leave as mixed** exports it exactly as you hear it.
- The AI can do all of this too: "duck the music under the voice", "match these clips to -14",
  "how loud is the mix?".
- **A clip that plays from one speaker only** can be put on both: see "Sound that plays from one
  speaker only" further down.
- **Hiss or hum under a recording** can be taken out: see "Noise reduction" further down.
- **A whole track at once** (its volume, pan, Solo, EQ and compressor) is in the Mixer: see
  "The Mixer" further down.

## The Mixer: whole tracks at once

The volume line on a clip changes that one clip. The Mixer changes **a whole audio track**: every
clip on it, together. Put the voice on one track, the music on another and the sound effects on a
third, and you set each kind of sound once.

![The Mixer: a strip for each audio track and the master, with the EQ and compressor of the chosen track](docs/mixer.png)

Open it with the **Mixer** button above the timeline (next to Curves). The button gets a blue line
under it when a track has something set.

**Each track has a strip:**

- **The fader** is the track's volume. 0 dB is unchanged, -6 is half, all the way down is silent.
  The bar next to it is that track's own meter while the video plays. Double-click the fader to
  reset it, or press Ctrl+Z to undo the last move.
- **Click the number under a fader to type the volume**: `-4.5`, `+3`, or `off` for silent. Enter
  sets it, Esc leaves it.
- **Pan** places the track between the left and the right speaker. It catches in the middle.
- **M** mutes the track. **S** is Solo: you hear only that track (and any other track on Solo),
  to listen to one thing on its own. The same M and S buttons are on the track in the timeline.
- **Master**, the last strip, is the volume of everything together.

**Solo also counts in the export.** What you hear is what you get, so a track left on Solo means
the other tracks are missing from the exported file. The Mixer says so in yellow while Solo is on,
and the Export window warns you before you export.

**Click a strip to see that track's EQ and compressor** on the right:

- **EQ** changes the tone. **Low cut** takes out rumble (wind, traffic, bumps on the microphone),
  **Bass** and **Treble** lift or lower the low and the high end, and **Mid** lifts or dips around
  the pitch you choose with **Mid at**. The blue line shows what the EQ does, from the lowest
  pitch on the left to the highest on the right. If you do not want to think about it, pick a
  **Preset**: "Voice: clearer", "Voice: warmer", "Music under a voice", "Less harsh", "Rumble
  off", "Phone / old radio". The list shows the preset that is on, and reads **Custom** once you
  move a slider yourself. A preset is a gentle correction: on a recording that already sounds
  right you will hear little, which is how it should be.
- **Compressor** turns the loudest moments down so loud and quiet come closer together, and
  quiet words are easier to hear. Pick a preset ("Voice: gentle", "Voice: strong", "Music: hold it
  together", "Catch the peaks") or press **Add** and set it yourself. The line under the sliders
  tells you in numbers what the current setting does.
- **Is the compressor doing anything?** A compressor only touches sound that is louder than its
  **Threshold**. Play the video and watch the orange bar under the sliders: it grows while the
  compressor is turning the sound down, and the words next to it say by how much. If it says
  **Not working right now**, your sound never gets that loud: lower the Threshold until the bar
  starts to move on the loud words. The **Comp** tag on the track's strip turns orange while it
  works.
- **On** switches the EQ or the compressor off for a moment so you can hear the difference; its
  settings stay. **Take off** removes it.

A good start for a talking video: on the voice track, EQ "Voice: clearer" and compressor "Voice:
gentle". On the music track, EQ "Music under a voice", then duck it under the talking (Sound
side). Then press **Measure the mix** on the Sound side.

Good to know:

- The order on a track is: its clips together, then EQ, compressor, volume, pan. Then all tracks
  meet in the master.
- **What you hear is what is exported.** The preview and the export use the same maths for the
  volume, pan, EQ and compressor; the editor's own test compares the two sample by sample.
- Each sequence has its own Mixer. A sequence used as a clip brings its Mixer along.
- A clip's own volume, fades and ducking still work as before, underneath the track's settings.
- The AI can do it: "put the voice preset on A1", "pan the guitar a little left", "solo the
  music", "bring the master down 3 dB".

Not in the Mixer yet: volume that changes over time for a whole track (use the clips' own
volume lines for that), and effects such as reverb. Noise reduction is a setting of a clip, not
of a track: see "Noise reduction" below.

## Noise reduction: taking a steady noise out of a recording

A hiss, a hum, an air conditioner, the tone of the room: a steady noise that sits under the whole
recording. The editor can take most of it out.

![The Sound side: Noise set to Medium, and the clip marked "less noise" on the timeline](docs/noise.png)

Select the clip (the picture or its sound), open **Sound** on the right-hand side, and under
**Noise** choose:

- **Light** takes the edge off (about 5 dB less noise). The safest.
- **Medium** is clearly less noise (about 9 dB). A good first try.
- **Strong** takes out as much as it can (12 dB and more). Listen to the voice afterwards: pushed
  this far, a voice can start to sound thin or watery.
- **Off** is the sound as recorded.

How it works, in plain words:

- **The editor finds the noise by itself.** It looks for the quietest moment of the recording,
  where only the noise is heard, learns what that noise sounds like, and takes it out of the
  whole recording. So it works best on a recording that has at least a short pause in it.
- **It works in the background.** A blue line says "Cleaning the sound… 42%". Until it is done
  you hear the sound as recorded; then the line turns green and says "Cleaned. This is what you
  hear now, and what is exported". A long file takes a little while the first time. After that it
  is instant, also the next time you open the project.
- **What you hear is what is exported.** The preview and the export use the very same cleaned
  sound. If you export before the cleaning is done, the export simply waits for it.
- **Your footage is never touched.** The cleaned sound is kept in the editor's own cache, not
  next to your files. On another computer the editor makes it again by itself.
- The clip is marked **✧ less noise** on the timeline.
- It stays in step with the picture, and it works together with speed changes, the left / right
  choice, the volume line and the Mixer.
- The AI can do it: "take the hiss out of the interview clips".

What it cannot do: sudden sounds (a door, a cough, a car passing), echo, and wind that keeps
changing. Those are not steady, so there is nothing for it to learn. For rumble, **Low cut** in
the Mixer's EQ is often the better tool, and the two can be used together.

## Sound that plays from one speaker only (left and right)

Sometimes a microphone is recorded on one side only, and the clip plays from the left speaker (or
the right one) alone. Or a recording has two microphones, one on each side, and you want just one
of them.

![The Sound side: the editor says the sound is only on the left, and offers to put it on both sides](docs/sides.png)

Select the clip, open **Sound** on the right-hand side, and look under **Left and right**:

- **As recorded** leaves the left on the left and the right on the right.
- **Left on both** plays the left side of the recording from both speakers. (Premiere calls this
  "Fill Right with Left".)
- **Right on both** plays the right side from both speakers ("Fill Left with Right").
- **Both mixed** mixes the two sides together, in the middle.

**The editor tells you when it sees it.** If the selected clip's sound is on one side only, a
yellow line says so, with a **Put it on both sides** button that does it in one click.

This is different from **Pan** in the Mixer: pan moves a whole track towards one speaker, while
this fixes which side of one recording is used. The AI can do it too: "this clip only plays on
the left, put it on both sides".

A file with a single channel (mono) plays from both speakers by itself; nothing to set. It now
plays at the same level in the preview as in the export (the preview used to play such files a
little louder than the export came out).

## Changing how a motion preset moves

Select an animated title and open the **Clip** tab. Under **Motion** every preset now shows its
own settings, and you can drag them while you watch the title in the viewer:

- **Speed** makes the whole move faster or slower (100% is how it was approved).
- **Starts after** makes the title wait before it starts moving.
- **Play it backwards at the end** makes the title leave the way it came in, at the end of the
  clip. Word Swap, Counter Roll and Cube Rotate do not have it because they step through words
  instead of arriving once.
- **The preset's own settings**, one to three each. For example Stomp has Gap between words,
  Bounce and Drop height; Glitch has Strength, Glitch length and Aftershock; Stamp has Angle, Kick and
  Worn ink. Times are counted in frames at 30 a second. Hover a slider to see what it does.
- **Double-click** a slider to put that one setting back. **Reset settings** puts all of them back.
- Changing a title to a different preset starts that preset with its normal settings.
- **Save as my style...** keeps the settings with the style, so "my slower Stomp" is one click
  on the next title, in every project.
- The AI can change the same settings: ask for "make the Stomp snappier" or "have it leave the
  way it came in".

## Shapes and gradients

Click **Shape** in the toolbar and pick one. It lands at the playhead on a free track above your
video, like a title.

- **Plain shapes:** Rectangle, Circle, Line, Triangle.
- **Ready-made, some animated:** Lower-third bar (wipes in from the left), Underline (draws
  itself), Bottom gradient (darkens the bottom so text reads), Vignette, Color background, Pop-in badge.
- **In the Clip tab** you can change everything: the shape, its color and how solid it is, a
  gradient with a second color and direction, an outline, rounded corners, width, height, place,
  turn and opacity. **Square** makes it as tall as it is wide (a true circle or square), and
  **Grows from** picks the point that stays put when it changes size.
- **In the viewer:** drag a shape to move it and drag a corner to resize it. A shape that covers
  most of the picture has to be selected on the timeline first, so a stray click does not grab it.
- **Animate it** with the same ◇ keyframe buttons as everything else. The ready-made animated
  shapes are just keyframes too: select one and you will see its diamonds, and you can move or
  change them. A bar that wipes in is a rectangle that grows from its left edge with two Width keyframes.
- Shapes can be faded, cut, moved between tracks and layered under or over titles like any clip.
  The export shows exactly what the preview shows.

## 3D shots: working a shot out before it is filmed or generated

A **3D shot** is a clip that is a small scene the editor draws: a camera, a ground, and
stand-ins made of blocks, each in one flat color. It is for planning ("previz"): where the
camera is, which lens, who stands where and how they move. Nothing in it is meant to look
finished. When the shot is right you export it, and that clip is the reference you give to a
video model, or the plan you film by. The flat colors are how you name things in a prompt:
"the red person runs to the blue car".

- **Add one:** **+ 3D shot** in the row of tools above the timeline (or right-click a track,
  **Add a 3D shot here**). It lands at the playhead with one person in it. One shot is one
  clip: a storyboard of five shots is five of them in a row, each as long as its shot.
- **Move the camera in the picture:** with the shot selected, drag the picture to go around
  what the camera looks at and higher or lower, turn the mouse wheel to come closer, and hold
  Shift while dragging to move what it looks at.
- **Move what is in it:** drag a stand-in over the ground. Alt + drag turns it, Shift + drag
  lifts it. Its name is written over it, and the one you touched last is the one the Clip tab shows.
- **The Clip tab** has it all as sliders with numbers you can type: Orbit, Height, Distance,
  Lens (in millimetres: 24 is wide, 85 is close and flat), Pan, Tilt, Roll and Shake (a
  hand-held wobble); buttons for ready-made angles (Front, ¾, Side, Behind, High, Top, Low);
  **See everything**, which moves the camera back until the whole shot is in the picture,
  **Reset camera**, and **Clear move**, which takes a camera's move away and leaves it as it
  stands at the playhead, so you can frame the shot afresh; and under **In the shot** the
  list of stand-ins: add a person, vehicle, creature, box, ball, tree, wall or building, name
  it, give it a color, place, turn and size it.
  **Tip** and **Lean** tilt it forward or to the side: a ball that rolls, a lid that opens,
  someone ducking out of the way.
- **Anything else is built for you.** An AI that works in the editor can put together an
  object of its own from boxes, balls, cylinders and cones: a chest with a lid, a rock arch, a
  cliff, a bridge. It is then one thing in the list like the others: you drag it, turn it,
  size it, color it and animate it, and you can ask the AI to change how it is built.
- **A move is keyframes,** like everything else: press ◇ beside Orbit at the start of the clip,
  go to the end, change Orbit, and the camera travels between the two. The same for a
  stand-in's place. The diamonds on the clip and the Curves panel work on them as usual.
- **Light:** at "flat" every stand-in is exactly its one color, which a video model reads
  best. Turn Light up for a sun and shadows when you want to judge the shot yourself. The
  lines on the ground are one metre apart, so you can see how far things move.
- **Grey box:** tick **Grey box** under "Look of the shot" and the whole shot is drawn in
  greys, lit, with no outlines and no lines on the ground. Pick a stand-in and tick **Keeps
  its color in the grey box** for the few things your prompt names by color (the person, the
  thing the shot is about). Use it when the video model also gets pictures of how things
  should look: the grey clip then says only where things are, how big, and how the camera
  moves, and there is nothing in it for the model to copy the look from. In the prompt, say
  that the grey video is only for position and camera, say what each colored shape stands for,
  and list the grey shapes among the things that must not appear. Flat colors (grey box off)
  suit a model that gets the clip alone.
- **Keep stand-ins plain.** A model that repaints your clip keeps every shape in it: a rock
  built from a ball and a box comes back as a rock with a box in it. Give a stand-in the
  outline of the real thing and no detail the real thing does not have.
- **Hand it on:** select the clip, press **/** to put In and Out around it, and export. An AI
  that works in the editor can build and change shots with the same controls, and can tell
  you where each stand-in shows in the picture.

- **A whole short** is a row of 3D shots, one clip for each shot of your storyboard: a wide
  one, a close one, the next. Ask an AI that works in the editor for the story shot by shot
  and it builds the set once, puts it in every shot, and gives each shot its own camera and
  action. Export one shot at a time as the reference for a video model, or the whole row to
  see whether the story works.

Not in this first version: bringing in your own 3D models, building an object from parts by
hand (that is done through an AI or a command), and arms and legs that move during a shot: a
figure can be built in a pose, and then moves, turns and leans as a whole.

### Camera movement

Select a 3D shot. In **Clip → Camera**, open **Camera Movement** below the angle buttons.
The name on the right tells you which rig is active. **Standard** plays the camera keys as
drawn. Choose **Reset movement** to return to Standard and keep the underlying keys.
**Clear move** removes the camera keys and the rig. **Reset camera** starts over.

<!-- packaged
Try **Open → Guide → Sunset Junction.vedit** in the program folder. Its eight shots use only
built-in shapes, so there are no files to find. Use **Save As** in Documents before editing
the example. Try the side tracking shot, then the last shot to see the camera settle.
-->

**Follow a stand-in**

1. Pick **Character follow** under Preset and choose a Target. Use **Follow position** to
   move with it, **Keep subject framed** to aim at it, or both. A tripod stays put and turns.
   If the target is hidden or removed, choose a visible one to resume.
2. Set **Orbit** to 0 for the marked Front, Behind, Left and Right bearings. The bearing
   adds to Orbit. **Turn with subject** makes the offset rotate with the subject. Leave
   it off to keep the camera on the same side of the street when the subject turns.
3. Use **Distance** for the arm length. Adjust **Height offset** under **Response and
   path** for eye level. Frame X and Y are fractions from the left and top. A larger Y
   leaves more room above. Use Pan and Tilt to trim the aim by hand.
4. **Response** in milliseconds controls how long it takes the body to catch up. Start
   with 150 ms. Weight and Smoothing soften its changes of direction. Low Damping lets
   it pass the stopping point a little. **Reaction** delays the input. **Look ahead**
   projects recent subject motion forward in seconds. Try 0.1 s for a walking shot.
   With Follow and framing both on, the lens aims at the live subject even as the body lags.

**Choose a move**

| Rig | What to try |
| --- | --- |
| Tripod | Key Pan and Tilt or choose a target. Position stays at the first camera point. |
| Dolly | Key the target X, Y and Z to lay a rail. Push in or pull back with negative travel. Dolly zoom adjusts the lens with distance. |
| Steadicam | Follow a walk with a little drift and smoothing. |
| Handheld | Set drift, rhythm and variation for a repeatable operator movement. |
| Shoulder camera | Use the walking rhythm and increase stabilisation for a steadier step. |
| Drone | Set lift, travel and turn radius. Level the horizon to remove banking. |
| FPV | Key a path through the set. Adjust speed and bank for faster turns. |
| Crane / jib | Distance is the arm. Sweep and elevation swing it around the pivot. |
| Vehicle mount | Pick the vehicle. Use a local offset and adjust the vibration. |
| Orbit | Set Distance and a signed sweep in degrees. For a faster orbit increase the sweep over the same shot. |

Click a value to type it. Double-click a movement slider to reset it. Under **Path from
above**, click a white point and edit it with the usual camera controls. Add points at the
playhead. The gold wedge shows viewing direction. The overview samples long paths and shows
up to 100 key points. Use the timeline or Curves for the others. **Response and path** lets
you use the original easing, straight XYZ segments or a curved rail through the keys. Even
speed uses distance along that rail. Rail and turn limits stretch fast moves, so the last
point can land beyond the end. Orbit accepts multiple turns. Pan and Roll take the short
way around. Lens, orientation and position can have separate keys.

**Avoid obstacles** shortens the arm when a building, wall, box, vehicle or custom object
gets in the way. It uses boxes around objects. Leave it off for fly-throughs and for sets
built as a single hollow object. Check tight corners by eye.

**Record your own take**

Set a range in timeline seconds under **Recording range and key reduction**, or use the
whole clip. **Record movement** starts playback. Drag anywhere on the picture to orbit,
Shift + drag to move the target and turn the wheel to change distance. **Stop recording**
lets you review the take with Play. At the end of the range it stops for you. Set **Smooth
take** and click **Reprocess** to try a smoother version. **Cancel take** discards it.
**Accept take** writes keys for the controls you moved in that range. Undo restores the
previous move. Accept before saving or exporting. An unrelated project edit cancels an
unaccepted take. Duplicate the shot first to keep another version.

**Bake movement** combines the rig with the current camera animation. It samples the shot
at the sequence frame rate and asks before replacing the camera tracks, including Lens,
Shake and the target. Subject keys stay independent. The rig switches off and the result
is ordinary editable keys. Undo returns to the rig. The max error is per track, in metres,
degrees or millimetres. Use zero for exact samples. For more than 36,000 frames, split
the shot first. Splits and trims keep the original movement clock.

**Save and manage presets** stores a recipe on this computer. Give it a new name to save
a copy. Custom presets can be renamed or deleted. Copy the recipe text to share, or paste
one under a new name and choose **Import recipe**. The shot keeps its own settings even
if you delete the preset. Pick the subject for each new shot.

**Optics and exposure** uses a 36 mm horizontal gate by default. Choose a focal length
or key Lens. With depth of field on, set the starting and ending focus distances for a
rack focus, or focus on your target. A low f-number gives more blur. Breathing varies
the field of view with focus. Shutter angle controls blur during movement. More samples
smooth the result and take longer to draw. The same count is used for preview and export.

For a **sharp reference** leave depth of field off, set Shutter to zero and hide the
metre lines under Look of the shot. Labels, path markers and the recording indicator are
editor controls and stay out of the export. Select the shot, press **/** and export the
In/Out range. Keep a copy in this version if you go back to an older editor. Older copies
do not know about movement rigs.

## A film that came as one file: cut it into its shots

A video that was edited somewhere else, or that a video model made in one go from your previz,
arrives as one long clip with its cuts already in it. To move a shot, shorten one or drop one,
each shot has to be a clip of its own first.

**Right-click the clip → Cut at scene changes.** The editor looks through the clip's picture,
finds where it cuts, and cuts the clip there, with its sound. A moment later the one clip is a row
of clips, one for each shot.

- **Nothing moves and nothing is lost.** The pieces lie end to end and play exactly what the one
  clip played. Each piece starts on the first frame of its shot, so no piece begins with a frame
  of the shot before it.
- **One undo** puts the clip back together.
- **What it finds:** hard cuts. A shot with a lot going on (running, a shaking camera, dust) stays
  one clip. A dissolve from one shot into the next is not a cut and is not found: split there by
  hand.
- **A clip of one shot** is left as it is, and the line at the bottom of the window says so.
- It follows the clip as it is on the timeline: a trimmed clip is only cut inside what it uses,
  and a clip that plays faster or slower is cut where its cuts play.
- An AI that works in the editor can look harder or less hard ("high" or "low" instead of the
  usual setting) when a film's cuts are faint or it found too many.

Not for pictures, titles, 3D shots, freeze frames, a sequence inside another, or a clip that
plays backwards (switch that off, cut, and switch it on again for the pieces).

## Keyframes (animating over time)

A keyframe says "at this moment, this setting has this value". With two or more, the editor moves
smoothly from one to the next. You can animate **Size**, **Left / right**, **Up / down** and
**Opacity** of video, pictures, titles and shapes, the **Width**, **Height** and **Turn** of
shapes, and the **Volume** of audio clips.

- **Start animating:** select the clip, park the playhead where the move should begin, and click
  the small **◇** next to the slider in the **Clip** tab. Move the playhead to where the move
  should end and change the slider. That sets the second keyframe.
- **While something is animated**, changing its slider, or dragging the clip in the viewer, sets a
  keyframe at the playhead instead of changing the whole clip.
- **◆** means there is a keyframe at the playhead (click it to remove that one). The small arrows
  on each side jump to the keyframe before and after.
- **How the move runs:** under the sliders, each animated setting has a menu: Even, Ease in and
  out, Ease out, Ease in, or Hold. It applies to the move that starts at the keyframe before the
  playhead.
- **Take an animation off:** the ✕ next to that menu. The value at the playhead stays.
- **On the timeline**, keyframes show as small yellow diamonds on the clip. Click one to go to it.
- Keyframes stay on the footage they belong to when you trim, split or change a clip's speed, and
  the export shows exactly what the preview shows.

A slow push-in, for example: ◇ on Size at the start of the clip, go to its end, drag Size to 115%,
then pick **Ease in and out**.

## Moving sound apart from its picture

A video clip and its own sound are linked: click one and both are selected, and they move, trim and
split together. Three ways to handle them separately:

- **Alt+click** a clip to select just that one, then drag or trim it. Good for a quick nudge.
- **Linked** button in the toolbar: click it to turn linked selection off (it then reads
  **Unlinked**). Every click, move and trim now handles picture and sound one at a time. Click again
  to turn it back on. The clips stay linked underneath.
- **Unlink for good:** select the clip and press **Ctrl+L**, or click **Unlink picture and sound** in
  the Clip tab. They become two ordinary clips. Select both and press Ctrl+L to link them again.

If linked picture and sound have drifted apart, both show a small red mark with the offset
(for example +0.50s), so you can see it and drag them back or undo.

Sound effects and music you import are separate audio clips already: drop them on A2 or A3 and
move them freely.

## Stabilize: taking the shake out of handheld footage

Select a video clip, open the **Clip** tab, and under **Stabilize** pick a strength.

![The Clip tab with Stabilize set to Medium: "Steadied. The picture is enlarged by 11%"](docs/stabilize.png)

- **Light** takes out the small, quick shake and keeps the camera's own moves as they are.
- **Medium** is the usual choice for handheld footage: the shake goes, pans and walks turn smooth.
- **Strong** irons out nearly everything, slow sway included.
- **Hold still** makes it look like a tripod shot: every frame is lined up with the clip's first
  one. Only for a shot where the camera was meant to stand still (a product on a table, an
  interview). On a shot that pans or walks it would fight the move.
- **Off** puts the footage back as it was shot.

How it goes:

- **It works in the background.** The editor first looks at how the camera moved, then makes a
  steady copy to show. A line under the buttons says how far it is; until it is done you see
  the footage as it was shot, and you can keep working. On the timeline the clip reads
  **≈ steadying…** and then **≈ steadied**.
- **The picture is enlarged a little.** A steadied picture moves inside its frame, so it is
  enlarged just enough to keep its moving edges out of sight. The line tells you by how much.
  Shakier footage and stronger settings need more; if it says a lot (over about 14%), a lighter
  setting keeps more of the picture and stays sharper.
- **The export is made from the original footage**, steadied in exactly the same way, so it has
  the original's quality and the motion you saw. An export waits for the steadying if it is
  not done yet.
- **Only the part you use is worked on** (with a couple of seconds on each side), so a short
  piece of a long recording is quick. A small trim keeps the result; trimming or slipping far
  outside that part works out the new part, in the background again.
- **Your footage is never touched.** The steady copies are kept in the editor's own cache, not
  next to your files, and are made again by themselves on another computer.
- The AI can do it: "the second shot is too shaky, steady it", "make the product shot look
  locked off".

Good to know: it takes time. As a guide, on the computer the editor was built on, a 4-second
piece of an upright 3K camera clip on a network drive took 20 to 30 seconds to steady, and a
steadied clip exports about three times slower than a plain one (the export reads a few
seconds before the clip to follow the camera's path). Footage from a camera or gimbal that
steadies by itself hardly changes at Light to Strong; **Hold still** is what still does
something for it. It suits footage with something to hold on to: a shot of plain sky or water,
or one in the dark, gives it little to go by. It works on clips of video files; a still picture,
a title and a sequence used as a clip have nothing to steady (for a sequence, open it and steady
the clips inside).

## Speed and freeze frames

Select a video or audio clip and open the **Clip** tab.

- **Speed:** click 25%, 50%, 75%, 100%, 150%, 200% or 400%, or type any percentage and press Enter.
  The same footage is used, so a faster clip gets shorter and a slower one longer. The clip's sound
  changes with it and keeps its pitch. Captions follow the new timing.
- **Move the clips after it** (on by default): the clips after this one slide along, so nothing gets
  covered and no gap is left. Turn it off and a faster clip leaves a gap, while a slower one stops
  at the next clip.
- **Freeze frame:** park the playhead on the frame you want and click **Freeze frame at playhead**.
  The clip is cut there, a still of that frame is put in (2 seconds unless you change the number),
  and everything after moves later. The sound has a gap for that long.
- **Change a freeze frame's length:** select it and type a new **Hold for** value, then press Enter.
- **Play backwards:** tick it, or press **Shift + R**, and the clip plays from its end to its start.
  With several clips selected the switch turns them all; pressed again, it turns them all back. It keeps its place, its
  length and its speed (a speed ramp too), and its own sound is turned round with it. Trims, splits
  and transitions work as on any clip. The editor first makes a backwards copy of the stretch the
  clip uses, in the background; the line under the tick says how far it is, and until it is done the
  clip shows nothing and is silent. You can keep working meanwhile, and an export waits for it.
  Your footage is never touched: the copy is kept in the editor's own cache, not next to your files.
  The same switch is in the clip's right-click menu, and the key can be changed in Help like any
  other. It is for footage and sound from a file: not
  for a picture, a title, a freeze frame or a sequence used as a clip (open the sequence and
  reverse the clips inside). A clip that plays backwards has no captions, and it cannot be
  stabilized as well: switch one off for the other.
- Clips at another speed show their percentage on the timeline, a clip that plays backwards shows
  **◀ backwards**, and a freeze frame shows a snowflake.
- As with cuts by transcript, **lock a track** (a music bed) to keep it from being moved.

## Fades and cross dissolves

- **Fade in / Fade out** in the Clip tab fade the picture from or to nothing and the clip's sound
  from or to silence. They work on video, pictures, titles and audio clips. Slanted marks on the
  timeline clips show them.
- **Cross dissolve:** press **Ctrl+D** to put a 1 second dissolve on the cut nearest the playhead
  (or on the start of the selected clips), or use the **Dissolve** slider in the Clip tab. The
  linked sound cross fades too. A striped box on the cut shows it.
- A dissolve blends the end of one clip with the start of the next, so it needs a little spare
  footage past the cut on both clips. If a clip is used right to its very last frame, the dissolve
  comes out shorter and the editor says so; trim that clip end back a little for a longer one.
- Audio clips also get a **Volume** slider here.

## Color and effects

Click a video clip or a picture, then open the **Clip** tab (or double-click the clip) and scroll to
**Color** and **Effects**.

![Color and effects in the Clip tab, with an adjustment layer on the timeline](docs/effects.png)

**Color**

- **LUT files…** opens the **LUTs** tab: ready-made looks from .cube files (see **LUT files** below).
- **Looks:** High contrast, Punchy, Soft, Black & white. A look is a starting point: it sets the
  sliders, and you can move them afterwards.
- **Contrast, Brightness, Saturation:** the broad strokes.
- **Temperature:** left is cooler (bluer), right is warmer (more orange). For footage that came out
  too blue or too yellow.
- **Tint:** left is greener, right is more magenta. For a colour cast the temperature does not fix.
- **Exposure:** more or less light, in stops (+1 is twice the light).
- **Midtones:** lifts or darkens the middle of the picture; pure black and pure white stay put.
- **Blacks:** to the right the darkest parts lift (a faded, washed look); to the left they go deeper.
- **Color wheels** (Shadows, Midtones, Highlights): a color for one part of the picture only. See
  **Color wheels** just below.

**Effects**

- **Blur:** softens the picture. Its edges stay solid (no dark rim), and the amount is measured
  against the clip's own picture, so it looks the same when the clip is made bigger or smaller.
- **Sharpen:** crisper edges. A little goes a long way; too much looks harsh and brings out noise.

Double-click any slider or color wheel to put it back. **Reset color and effects** takes
everything off in one step. A clip with color changes shows a ◐ in front of its name. What you see is what exports.

### Color wheels: a color for the shadows, the middle, the highlights

The sliders above change the whole picture at once. The three **color wheels** under them each
color **one part** of it:

- **Shadows** colors the dark parts. The bright parts stay as they are.
- **Midtones** colors the middle (faces, most of a scene). Pure black and pure white stay put.
- **Highlights** colors the bright parts. The dark parts stay as they are.

This is how most film looks are made: one color in the shadows and another in the highlights.
Teal shadows with orange highlights is the famous one; blue shadows with yellow highlights, or a
little green in the shadows, are others.

![The three color wheels in the Clip tab: teal in the shadows and orange in the highlights turn a grey ramp teal on its dark side and warm on its bright side](docs/wheels.png)

**Using a wheel**

- The dot starts in the middle: no color. **Press or drag toward a color.** The direction is the
  color, and the further from the middle, the stronger it shows.
- The line under the wheel says what is set, for example **Teal 35%**, or **off**.
- Hold **Shift** while dragging for fine steps.
- **Double-click** a wheel to take its color off.
- A little is usually enough: 20% to 40% is a normal grade, and near the rim is a heavy, stylized
  tint. The Midtones wheel changes skin the most, so go easy on it.

A wheel adds to one color what it takes from the others, so it tints a part without making it
brighter or darker. For that, use the sliders: **Blacks** for the shadows, **Midtones** for the
middle, **Exposure** for the bright parts.

The wheels work on video clips, pictures and adjustment layers, and they are part of what
**Save this color as a LUT** keeps. What you see is what exports. The AI can set them too: "give
this clip teal shadows and warm highlights".

### LUT files: ready-made looks, in their own tab

A **LUT** is a ready-made color look in a small file ending in **.cube**. Camera makers give them
out to turn flat-looking "log" footage into normal color (DJI, Sony, Canon and the rest each have
theirs), and colorists share or sell them as film looks. You do not make one in the editor: you
bring the files in and switch them on for a clip.

![The LUTs tab: the LUTs on the selected clip with a tick and a strength each, and under them Save this color as a LUT](docs/lut.png)

They have a tab of their own, **LUTs**, between Clip and Captions.

- **LUT files** (the lower part) is your list. **Add LUT files…** takes as many .cube files as
  you like at once; dropping them onto the window works too. They stay in the list for every
  project.
- **Put one on a clip:** select the clip, then click the LUT in the list. Click it again to take
  it off. A ✓ shows which ones are on the selected clip.
- **On this clip** (the upper part) shows the LUTs the clip has. Each has:
  - a **tick** to switch it off and on, so you can compare with and without it;
  - its own **Strength**: 100% is the look as its maker meant it, less mixes it with the picture
    as it was (double-click for 100%);
  - **×** to take it off the clip.
- **Several on one clip:** a clip can carry more than one, for example the camera's conversion
  LUT and then a film look. The picture goes through them from top to bottom; the ▲ ▼ arrows
  change the order.
- **They come first.** The picture goes through the LUTs and then through the Color sliders and
  wheels in the Clip tab, so you can still warm it up or lift the exposure afterwards.
- **A whole section at once:** put the LUT on an **adjustment layer** (below) and everything
  under it gets the look.
- **Your files are copied, not moved.** The editor keeps its own copies in its folder
  (`user/luts`), so the looks travel with the editor, and your originals can stay or go.
- **Taking a project elsewhere:** **Package Project** copies the LUTs the project uses into a
  **LUTs** folder next to it, and the editor looks there first. If a LUT is missing anyway, a line
  at the top says which one, the clips show without it, and an export is refused rather than made
  without the look. **Add the LUT file…** brings it back.
- What the monitor shows is what exports, to the color step. Footage with 10-bit color goes
  through the LUTs before it is cut down to 8 bits, which keeps flat footage from banding.
- The AI can do it: "put the DJI LUT on all the drone shots", "ease that look off to 60%".

Only .cube files with a 3D table are taken (the usual kind), up to 65 entries a side. Another
kind (.3dl, .look) can be saved as .cube by the program it came from.

#### Saving a clip's color as a LUT of your own

When a clip looks the way you want (with the Color sliders and wheels, with LUTs, or all of
them), you can keep that look as **one LUT file of your own**:

1. Select the clip and open the **LUTs** tab (or click **Save this color as a LUT…** under the
   Color sliders in the Clip tab, which takes you there).
2. Under **Save this color as a LUT**, type a name (or leave the suggested one) and click
   **Save as LUT**.

The new LUT appears in the list below, like any other. Click it on another clip, put it on an
adjustment layer over a whole section, or use it in your next project: it is kept with the
editor, in its **user/luts** folder, so the list grows into your own library of looks. The file is
an ordinary .cube file, so it also works in Premiere, DaVinci Resolve and cameras.

- The clip you saved from is **not changed**. The note under the button says exactly what goes
  into the LUT (for example "DJI D-Log at 70%, then the Color sliders").
- **Blur, sharpen and masks are not part of it.** A LUT only knows "this color becomes that
  color"; it cannot soften a picture or work on one area of it.
- A name that is already taken asks whether to **replace** that LUT. Replacing changes every clip
  that uses it, in any project. Cancel, and type another name to keep both.
- The saved LUT gives the same picture as the settings it came from, to within a few of the 255
  steps of each color (a table has 33 entries a side and mixes in between).

#### Matching the look of a film, with the AI

Give the AI a picture of the look you are after (a still from a film, a screenshot) and say which
clip to work on: "make this clip look like this picture, then save it as a LUT called Night
Diner". The AI compares your frame with the picture, sets the Color sliders and the color wheels
in a few rounds (you watch it happen, and can nudge any slider or wheel yourself), and saves the
result as a LUT with the steps above. From then on that look is in your list for every project.

What to expect, honestly:

- The sliders set the overall picture (brightness, contrast, how deep the blacks are, how strong
  the colors). The wheels put a color into the shadows, the middle and the highlights. Between
  them that covers what most film looks are made of.
- It is a few rounds of looking and adjusting, not one click, and the same look sits differently
  on different footage: a shot lit by a window will not turn into a night street.
- Sliders and wheels cannot pick out one color and change only that (make only the greens darker,
  turn a red car blue), and they cannot copy film grain, glow or soft focus. If a look needs a
  single color moved, the AI can write a .cube file itself and add it to your list.

### Blur or darken only part of a clip

To blur the edges of a shot, darken them (a vignette), or hide one spot, you do not need a copy
of the footage. A clip's mask can do one of two things, and this is the second:

- **Show only this part** cuts the clip to the shape (see **Mask** further down).
- **Change only this part** keeps the whole clip, and the clip's blur, sharpen, color and LUTs
  apply only inside the shape, or outside it with **Invert**. The **Soft edge** blends from one
  to the other.

![A clip with darkened edges: the dashed oval in the picture marks the part that stays as it is](docs/area.png)

**In one click.** In the Clip tab, under **Only part of the picture**:

- **Blur the edges:** the middle stays sharp, the edges go soft.
- **Darken the edges:** a vignette.
- **Blur one spot:** a small oval to drag over a face or a number plate.

Each puts a soft oval on the clip, which you can drag in the picture straight away (drag a dot to
resize it). How strong it is, is the ordinary **Blur** or **Exposure** slider. Two of them go
together on one clip: blur the edges, then darken them, and both use the same oval.

**With a shape of your own:** give the clip a mask (rectangle, ellipse, drawn or pen), choose
**Change only this part** in the Mask section, and add a blur, a color change or a LUT. The
mask can **move over time** to follow something, the same way as any mask.

Good to know: a clip has one mask, so it either cuts the clip or limits its effects, and all
of the clip's effects share the one shape. For two different areas on the same shot, or to
change several clips at once, use an adjustment layer with a mask (below). The preview and the
export agree, soft edge included. The AI can do it: "blur the edges of this shot", "blur the
number plate and keep it blurred as the car moves".

### Adjustment layers: one look over many clips

An adjustment layer is an empty clip that changes everything on the tracks UNDER it, for as long
as it lasts. Use it to grade a whole section once instead of clip by clip, or to blur the picture
behind a title.

- **Shape ▾ → Adjustment layer** puts one at the playhead, on a free track above your clips (it is
  the purple clip in the picture above). Move it, trim it and split it like any clip.
- Select it and use the same **Color** and **Effects** controls in the Clip tab.
- **Amount** blends between the untouched picture (0%) and the full effect (100%).
- **Fade in / Fade out** bring the look in and out gradually.
- Titles and shapes on tracks under it are changed with the picture; anything on a track above
  it is left alone. So a title you want to keep clean goes above the layer.
- Turn it off with **Shift+E** to compare before and after.
- The AI can do all of this: "warm up the whole middle section a little", "blur the picture behind
  the title".

Not in yet: effects on titles and shapes themselves
(use an adjustment layer over them), and blur that changes over time.

## Moving keyframes, and the Curves panel

A keyframe is a moment at which a setting has a value you chose (the small diamonds on a clip).
Between two keyframes the setting moves from one value to the other.

**On the timeline**

- **Drag a diamond** left or right to move that moment in time. Every setting that has a keyframe
  at that moment moves with it. It lands on whole frames and stays inside its clip.
- **Click a diamond** to jump to it.
- **Right-click a diamond** for: Go to it, Show its curves, how the move leaves it (evenly, ease
  in and out, strong ease in and out, hold then jump), and Delete this keyframe.

**The Curves panel**

Press **Curves** in the row of timeline tools. A panel opens above the timeline showing every
animated setting of the selected clip as a line across the clip's length.

![The Curves panel: one line per animated setting, a point for each keyframe](docs/curves.png)

- **Drag a point sideways** to change WHEN the keyframe is. **Drag it up or down** to change HOW
  MUCH (up is more). While you drag, a label shows the time and the value.
- **Hold Shift** while dragging to move it only in time and keep its value.
- A point stops one frame before the next one, so keyframes never swap places by accident.
- **Click a point** to select it. The top of the panel then says what it is and offers its
  **ease**: how the move leaves that keyframe on its way to the next one.
- **Double-click the graph** to add a keyframe there, on the line in front.
  **Remove point** deletes the selected one.
- **Click a name on the left** to bring that line to the front. Each line is drawn across its own
  range of values, so two settings that move in the same way lie exactly on top of each other;
  the list on the left always shows them all.
- Click an empty spot of the graph to put the playhead there. The light blue line is the playhead.

**Eases**

| Ease | What it does |
|---|---|
| Even | The same pace all the way. |
| Ease in and out | Starts gently, ends gently. |
| Ease out / Ease in | Arrives gently / starts gently. |
| Strong ease in and out | A slow start, a fast middle, a slow end. |
| Strong ease out | Rushes off, then settles. |
| Strong ease in | Waits, then rushes. |
| Hold | Stays put, then jumps at the next keyframe. |

Everything here works for every animated setting: place, size, opacity, turn, a shape's width and
height, the volume of a sound, and a mask's place, size, turn and soft edge. The export follows
the same lines as the preview.

Not in yet: free curve handles (you choose from the eases above rather than bending the line by
hand), and selecting several points at once.

## Speed ramps: a speed that changes along the clip

A clip can start at normal speed, drop into slow motion and come back, or wind up from slow to
fast, all in one clip. That is a speed ramp.

![A speed ramp in the Curves panel: normal speed, down to 40% for the middle, and back](docs/speed-ramp.png)

**The quick way.** Select a video clip and open the Clip tab, section **Speed**:

- **Slow down** goes from normal speed down to 40% across the middle of the clip.
- **Speed up** goes from normal up to 250%.
- **Slow in the middle** dips to 40% for the middle of the clip and comes back.

Then press **Curves** above the timeline: the speed shows as a line. Drag its points sideways to
change where the change happens, up or down to change how fast or slow (up is faster), and click
a point to choose how smoothly it eases.

**By hand.** In the Speed section, the **◇** next to "Over the clip" adds a keyframe for the
speed at the playhead. Add one, move the playhead, add another, and change it in the Curves panel.

Good to know:

- **The clip keeps its length on the timeline.** What changes is how much of the file it gets
  through: slowed down it shows less of the file, sped up it shows more. If you need more of the
  shot, drag the end of the clip out; it goes as far as the file allows at that speed.
- **The sound follows**, in step with the picture and at its normal pitch.
- Splits, trims and partial exports keep the ramp exactly where it was on the footage.
- Captions on a ramped clip stay with the words.
- **Even speed again** (or any of the plain speed buttons) takes the ramp off.
- The clip is marked **⤴ speed ramp** on the timeline.
- The AI can do it: "slow the draw to 40% and ramp back up as it holsters".

Limits: speeds go from 10% to 1600%. Very slow motion repeats frames (there is no frame blending
or made-up in-between frames), so slow motion looks best on footage shot at a high frame rate.
The thumbnails and the waveform on a ramped clip are drawn as if its speed were even.

## Templates: a group of clips you can reuse

A template is a group of clips saved as one thing: a lower third (its bar, its title, how they come
in), an end card, a logo with its animation, an adjustment layer set up the way you like. You make
it once and then drop it into any video.

![A lower third saved as a template, in the Media tab, and used several times on the timeline](docs/templates.png)

- **Save one:** select the clips (drag a box around them, or Shift-click), right-click one of them
  and choose **Save these clips as a template**. It is named after its first title; right-click it
  in the Media tab to rename it.
- **Use one:** templates are at the top of the **Media** tab, under **Templates**. Drag one onto
  the timeline, or double-click it to put it at the playhead. You can also right-click an empty
  stretch of a video track and choose **Add the template "…" here**.
- **It never covers what is there.** A template lands on the lowest tracks that are free for its
  whole length, starting from the track you dropped it on, and adds tracks on top when there are
  not enough. Its clips keep their order in the stack and their timing to each other.
- **Everything stays editable.** What lands on the timeline are ordinary clips: change the words,
  the colors, the keyframes, the length. Changing them does not change the template, and deleting
  a template does not change the videos that already use it.
- **A template with footage or sound** remembers which files it uses and brings them into the
  project. The files themselves are not copied: on another computer they need to be in the same
  place, or you relink them as usual.
- Templates belong to the editor, not to one project, so they are there in every video. They are
  kept in `user/templates.json` inside the editor folder and move to another PC with it.
- The AI can do it: "save the selected clips as a template called Lower third", "put the Lower
  third at 12 seconds and make it say Anna Reyes / Head Roaster".

Limits: a sequence used as a clip cannot go into a template (the sequence lives in its project).
A template is a copy at the moment you saved it: to change it, put it on the timeline, change it,
save it under a new name and delete the old one.

## Heavy footage: lighter copies to edit with (proxies)

4K video, and video in formats that are hard to play back (HEVC / H.265, 10-bit color, 60 frames
a second), can make the preview stutter and scrubbing lag, even on a good computer. The usual
answer is a **proxy**: a small, easy copy of the file that you edit with, while the finished
video is still made from the original. The editor does this for you.

**Video from AI generators (and some phones) counts as heavy too**, even at Full HD. A video
file holds a full picture only now and then (a key picture) and builds the pictures in between
from it. A camera writes one about every second. A generated clip often has a single one for
its whole five or ten seconds, so every time you drag the playhead into it, the computer works
its way through the clip from its start before it can show you the picture: it plays fine, but
dragging through it is slow. The editor notices such a file ("a key picture only every 10
seconds") and offers lighter copies, which have a key picture every 12 frames.

![The editor says that three files are heavy to edit with and offers to make lighter copies](docs/proxy-offer.png)

- **The editor tells you.** When you bring in video that is heavy, a blue line at the top says so
  in plain words, with the reason (4K, HEVC, 10-bit color ...), and offers **Make lighter
  copies**. You do not have to know what a proxy is or when you need one.
- **One click.** The copies are made in the background while you keep working. A line shows how
  far they are, and each file switches over by itself when its copy is ready. In the Media tab
  such a file is marked **lighter copy**, and so is each of its clips on the timeline
  (**▸ lighter copy**), so you can see at a glance what you are looking at.
- **Your export is not affected.** The export always reads the original files, at full quality.
  The lighter copies are only for what you see while editing.
- **Frame for frame the same.** A copy has exactly the pictures of its original at the same
  moments, so cuts, keyframes and timing land where you put them.
- **Check the real sharpness any time.** While lighter copies are showing, the program monitor
  has a small button, **Lighter copies**. Click it to see the **Originals** (they may stutter),
  and again to go back.
- **Your footage is never touched.** The copies are kept in the editor's own cache, not next to
  your files. On another computer, or after the cache was cleared, the editor makes them again
  by itself when you open the project.
- **Not now** puts the offer away until you open another project. **Do not ask for this
  project** switches it off for that project.
- **By hand:** right-click a video file in the Media tab: **Make a lighter copy to edit with**,
  or **Stop using a lighter copy of it**.
- The AI can do it: "the preview is stuttering, make proxies of the heavy clips".

Good to know: a copy is 720 lines high, so fine detail looks softer in the preview than it will
in the export. Making a copy takes a moment the first time: on the computer the editor was
built on, an upright 3K HEVC 10-bit clip from a DJI camera was copied about three times faster
than it plays (20 seconds of footage in under 7 seconds), and the copy was about thirty times
smaller than the original. After that it is instant. The copies take disk space; the
editor keeps them under 20 GB and removes the ones used longest ago.

## Video with see-through parts (caption and title overlays)

Some tools save captions, titles or effects as a video that is see-through wherever it has no
drawing: a **.webm** file made that way. Put it on a track above your footage and the footage
shows through it, in the monitor and in the export, like a picture with see-through parts does.

- Nothing to switch on: the editor sees it in the file.
- Such a file is never given a lighter copy (the copy would be solid and cover what is under
  it), and the editor does not offer one.
- Other video formats (.mp4, .mov from a camera or a phone) have no see-through parts: they
  always cover what is under them.

## Scrubbing

Drag the playhead along the ruler and the program monitor follows while you drag: it shows each
frame as soon as it has it, and keeps the last one up in the meantime. With light footage that is
as good as instant. With heavy camera files (4K, long recordings) it updates a few times a second,
because each frame takes real work to fetch; when you stop, the exact frame under the playhead shows. Lighter copies (the section above)
are what makes heavy footage scrub smoothly.

**Hold Shift while you drag** (or click) and the playhead clicks onto the nearest cut, marker, In
or Out when it comes close; a white line shows where it sits. Let go of Shift and it moves freely
again. Good for landing exactly on a cut without zooming in.

## Looking closer: zoom and move around in the program window

The program window normally shows the whole frame, as big as the panel allows (**Fit**). You can
look closer, or from further away, without changing the video in any way.

- **Ctrl + mouse wheel** zooms in and out where the mouse is.
- Once zoomed, the **mouse wheel** alone moves the view up and down (**Shift + wheel**: sideways),
  and **dragging with the middle mouse button** (the wheel, pressed) moves it freely.
- The small button next to **Guides** shows the size you are at (**Fit**, or a percent). Click it
  for **Fit**, **25%**, **50%**, **100%: real pixels**, **200%**, **400%** and **Back to the
  middle**. It is lit while you are not at Fit, so you can tell at a glance.
- **100%** shows one pixel of the video for one pixel of your screen: the honest view for judging
  sharpness and focus. **25%** and **50%** leave room around the frame, which helps when the box
  of a clip that is bigger than the frame, or sits half outside it, has handles you cannot reach.
- Titles, shapes, masks and the move box can be dragged while zoomed, exactly as at Fit.
- Leaving a note (**N**) goes back to Fit, because a note is circled on the whole frame.

This is only how you look at it. The export, and the frames the AI looks at, are always the whole
frame. (The source monitor does not zoom yet.)

## Guides over the picture: safe areas, and what the apps cover

A phone app lays its own buttons, your name and the caption over an upright video, and a TV may
cut off the edges of a wide one. **Guides** show those areas on top of the picture while you
edit, so a title or a face does not end up under a Like button.

![An upright video with the parts Reels, TikTok and Shorts cover dimmed, a sketch of the app's buttons on them, and the box to keep text in](docs/guides.png)

- **Guides** at the top of the program monitor shows and hides them (the **'** key does the
  same). The first time, the editor picks what suits the picture: what the phone apps cover for
  an upright video, title and action safe for a wide one.
- The small arrow next to it lists them all; tick as many as you like:
  - **Framing:** title and action safe (the two boxes Premiere shows), a centre cross, thirds.
  - **Phone apps:** Reels (Instagram, Facebook), TikTok, YouTube Shorts, or **All three at
    once**. Nothing is cut off in those apps: the whole video shows, but the app lays its own
    buttons down the right side, your name and the caption at the bottom and a bar at the top.
    The guide dims those parts and sketches the app's buttons on them; **Keep text in this
    box** marks what stays clear. Text that is clear with **All three at once** is clear on
    all of them.
    **Reels** is drawn as it really is on a phone, measured on real Reels in both apps: the
    buttons are a column down the right that only starts about half way down, your name and
    the caption sit low on the left, and the corner above the buttons is free. A tall phone
    also makes the video fill the screen, which cuts a thin strip off each side: that strip is
    striped, because it really is gone.
  - **Cut to another shape:** what is lost when the same video is exported as 4:5, square, 9:16
    or 16:9 (the "Fill the frame" choice in the Export window). These parts really are cut
    off, so they are shown darker and striped.
  - **Add my own…:** a name and how many percent of each edge is covered. It is kept with the
    editor, so it is there in every project.
- **Only a help on screen.** Guides are never in the export, never in a note's picture, and not
  part of the project.

Good to know: the phone-app areas are "about". Reels (Instagram and Facebook), measured on a
tall phone in December 2026: the bar covers the top 12%; the buttons the right 16%, from 46%
down; your name and the caption the lowest 17% on the left; 4.5% is cut off each side. That is
a Reel as it plays: a caption someone opens up covers more, and Meta's own, more careful
advice is to keep text out of the lowest 35%. YouTube Shorts: 15% top, 35% bottom,
18% right. TikTok publishes no exact numbers; the editor uses the commonly measured 7% top, 19%
bottom, 12% right. The apps change their layout now and then: if one is off, make your own.

## Markers that cover a section, with notes

A marker can be a single point, or it can be stretched over a section of the timeline: "this part
is the product shots", "this is where the music changes". Either kind can carry a name and notes.

![A section marker with its window open: name, notes, colour](docs/markers.png)

- **Markers have a row of their own**, labelled MARKERS, between the tools and the ruler. It
  appears as soon as the sequence has a marker (press **M**) and lines up exactly with the
  timeline. Everything you do to a marker you do in that row, so **the ruler under it is always
  free for moving the playhead**, also inside a section. A named marker shows its name next to it.
  Double-click an empty spot of the row to add a marker there.
- **Make a section:** hold **Alt** and drag a marker to the right. Or right-click a clip →
  **Mark this clip as a section**, which makes one exactly as long as the clip and opens it. Or
  open a marker and press **Section**.
- It shows as a **coloured bar in the marker row** from its start to its end, with a faint tint
  over the ruler and the tracks below it.
- **Drag the bar** (or the marker) to move the whole section. **Drag its end** to make it longer
  or shorter. Drag the end back onto the start and it is a single point again.
- **Click it** and its window opens: when it starts and ends, its **name**, a box for **notes**,
  its colour, and **Point** / **Section**, **Delete**, **Done**.
- **The notes only show in that window.** On the timeline a small white dot on the marker says
  "this one has notes", so the timeline stays clean.
- A section follows your edits: cut something out before it and it moves; cut inside it and it
  gets shorter. Both of its ends are snap points.
- The AI can read and write them: "what do my section notes say?", "mark 0:12 to 0:20 as B-roll
  needed".

## Right-click menus

Right-click almost anything and a menu opens with what you can do to it. Each line shows the key
that does the same thing, so the menus also teach the shortcuts. Esc, or a click anywhere else,
closes a menu.

![The right-click menu of a clip](docs/menus.png)

| Right-click on | You get |
|---|---|
| **A clip** | Cut, Copy, Paste here, Split here (where the mouse is, not at the playhead), **Cut at scene changes**, Delete, Ripple delete, Turn off / back on, Rename, **In and Out around this clip**, Unlink picture and sound, Cross dissolve at its start, Freeze frame here, Speed (half, normal, double), Reset color and effects, Take the mask off, **Make a sequence from these clips**, Open this sequence, **Show in Media** (finds the clip's file in the Media tab), Show its settings. |
| **An empty spot on a track** | Paste here, Paste here and make room for it, Add a marker / title / adjustment layer here, **Close this gap**, Select everything on the track, Move the playhead here. |
| **A track name** | Add a video or audio track, Hide / Mute, Lock, Select everything on it, Remove it (when it is empty). |
| **A marker** | Go to it, Name and colour, Delete. |
| **A file in Media** | Open in the source monitor, Put it on the timeline at the playhead, New folder, Remove from the project. |
| **A sequence** (its tab, or in Media) | Open, Rename, Make a copy, Put it in the open sequence, Close its tab (the sequence stays in Media), Delete (asks first). |

- Right-clicking a clip that is not selected selects it first (with its sound, when Linked is on).
  Right-clicking one of several selected clips keeps them all selected, so the command applies to all.
- A line that is greyed out cannot be done right now; point at it and it says why.
- **Paste here** lays the copy over whatever is at that spot (what was there is covered).
  **Paste here and make room for it** first moves everything after that spot later, on every
  track, by the length of what you paste, so nothing is covered and the timeline gets longer.

### Make a sequence from the selected clips: a group

Select a few clips, right-click one, **Make a sequence from these clips**. They move into a new
sequence of their own (Group 1, Group 2, …) and one clip, marked **▣**, takes their place. That
clip moves, trims, fades and takes effects as one piece.

- The group stays editable: open its tab (or right-click the clip → **Open this sequence**).
- A group of titles, shapes or a logo stays see-through around them, so the footage under the
  group keeps showing (see "It is see-through where it has no picture" below).
- If other clips sit between the ones you picked, the group goes on a free track rather than
  covering them.
- One Undo puts everything back.

## Sequences: several timelines in one project

A sequence is one timeline. A project can hold as many as you like, and they all share the same
media: a Reel cut and a YouTube cut of the same shoot, a rough cut next to the final, or a group
of shots you want to handle as one piece.

![The row of sequences above the timeline, the sequences in the Media tab, and one sequence used inside another](docs/sequences.png)

- **The row above the timeline** has a tab for each sequence. Click a tab to open it. The one you
  are working in is highlighted.
- **+ New** makes an empty sequence with the same size and frame rate. **+ Copy of this one**
  makes a copy to try another cut in, leaving the original alone.
- **Double-click a tab** to rename it.
- **The × on a tab closes the tab. It does not delete the sequence.** A closed sequence stays in
  the project: it is listed in the **Media** tab, marked **SEQ** and "tab closed", and a
  double-click there opens it again with its tab back in its old place. The row also shows a
  small **1 closed ▾** button that lists the closed ones. Use it to keep the row short when a
  project has many cuts. Closing the tab you are working in opens the nearest tab that is left;
  the last tab stays.
- **To delete a sequence for good**, right-click its tab (or the sequence in Media) and choose
  **Delete this sequence…**. It asks first. Only its timeline goes; the media stays in the
  project, and Ctrl+Z brings the sequence back.
- Each sequence keeps its own clips, tracks, markers, In / Out, notes, captions, size and frame
  rate. Undo works across them.
- A project you made before sequences existed simply has one, called Sequence 1.

### A sequence inside another: a group of footage as one clip

Once there are two or more, the sequences are also listed at the top of the **Media** tab, marked
**SEQ**. **Drag one onto the timeline** and the whole sequence comes in as a single clip, with its
picture and its sound. Dropped on a free track above or below what is already there, it replaces
nothing: its sound (or its picture) goes on a free track of its own, and a track is added when
there is none. Dropped ON a clip it takes that stretch of the clip, as any clip does (Ctrl+Z
brings it back, and the line at the bottom says so).

- That clip behaves like any other: trim it, move it, change its speed, size, colour, add a mask,
  a blend mode or a transition.
- To change what is IN it, open that sequence (double-click it in Media, click its tab, or
  **Open this sequence** in the Clip tab). The change shows everywhere the sequence is used.
- On the timeline it is marked with **▣**.
- A sequence cannot go inside itself, and one that is used inside another cannot be deleted
  until it is taken out; the editor says so.
- **How many, and how deep.** One sequence can hold as many others as you like, side by side or
  on top of each other, and the same one can be used several times (it was tried with 24 in one
  main sequence). They can go **four levels** inside each other: a main sequence, a sequence in
  it, one in that, and two more. A fifth level is refused, with a line at the bottom that says
  so; put that sequence's clips straight on the timeline instead.
- **Exporting** a sequence that has others in it first prepares each of those once (the line at
  the bottom counts them: "3 of 24"), then makes the video. So the first part of such an export
  takes about as long as exporting each of them by itself would.
- **It is see-through where it has no picture.** A sequence that holds only a title, a logo or
  a few shapes shows what is under it everywhere else, in the monitor and in the export. So a
  lower third built from a shape and two titles can sit over your footage as one clip, and be
  moved, sized, turned or faded as one. A sequence filled by footage covers what is under it,
  as before. Opened by itself, a sequence is always shown (and exported) on black.
  - What you do to the clip changes its picture and leaves the see-through parts see-through:
    colour, LUTs, sharpen, a mask, opacity, fades. Blur also softens the edges of its picture.
  - INSIDE such a sequence, a blend mode mixes a clip with what is under it *in that
    sequence*; where nothing is under it there, the clip simply shows as it is. An adjustment
    layer inside changes that sequence's own picture, never what shows through from outside.
    To change everything, footage included, put the adjustment layer in the outer sequence.

  ![A name bar built in its own sequence ("Lower third") and used as one clip over footage, which shows around it](docs/seethrough.png)

- A sequence that gets longer later does not stretch the clips that already use it: drag their
  end out.
- When you export, the sequences used inside are made into video files first ("Preparing …" at
  the bottom of the window), so an export with them takes a little longer.
- **Package Project** takes the media of every sequence, not only the open one.
- The AI can do all of this: "make a vertical copy of this sequence", "put the intro sequence at
  the start of the main one".

## Blend modes and masks

Both are at the bottom of the **Clip** tab, for video, pictures, titles and shapes.

![Blend mode and Mask in the Clip tab; the mask is the yellow dashed line in the picture](docs/layers.png)

### Blend mode: how a clip mixes with the tracks under it

Put a clip on a track above another, select it, and pick a mode from the list. The line under the
list says what the mode is for.

| Mode | What it does | Typical use |
|---|---|---|
| **Normal** | The clip simply covers what is under it. | Everything, most of the time. |
| **Screen** | Lightens. Black disappears. | Light leaks, sparks, smoke or fire shot on black. |
| **Add** | Lightens harder; bright parts burn to white. | Glows and flashes. |
| **Lighten** | Keeps whichever is lighter. | |
| **Multiply** | Darkens. White disappears. | Paper, textures, shadows on white. |
| **Darken** | Keeps whichever is darker. | |
| **Overlay** | More contrast; mid grey does nothing. | Grain, dust, textures. |
| **Soft light** | A gentler Overlay. | A colour wash. |
| **Hard light** | A stronger Overlay, led by the clip on top. | |
| **Difference** | Shows where two pictures differ. | Lining two takes up. |

- Opacity and fades still work: at 50% a blended clip shows half as strongly.
- One limit: a clip joined to its neighbour by a wipe, push, circle or zoom is laid normally. Use a
  cross dissolve or a plain cut on clips that have a blend mode. The Clip tab says so when it applies.

### Mask: show only part of a clip

- **Rectangle** or **Ellipse** starts a mask in the middle; **None** takes it off.
- **Left / right, Up / down, Width, Height, Turn** place it. **Round corners** is for the rectangle.
- **Soft edge** fades the mask out gradually instead of cutting hard.
- **Invert** shows everything EXCEPT the shape.
- **Show only this part / Change only this part** (on a video or a picture): whether the mask
  cuts the clip to the shape, or keeps the clip whole and limits its blur, color and LUTs to the
  shape (see **Blur or darken only part of a clip** above).
- The mask is drawn in the picture as a **yellow dashed line** while the clip is selected.
  **Move mask in picture** lets you drag it there. **Drag one of its four dots** to reshape it
  freely: the dot follows the mouse and the opposite dot stays where it is, so width and height
  change on their own. **Hold Shift** while dragging a dot to grow or shrink it in proportion
  instead. Esc when done.
- On a video or a picture the mask belongs to the clip: move, size, turn or mirror the clip and
  the mask goes with it. On a title, a shape and an adjustment layer it is placed on the frame.

**A mask on an adjustment layer** only changes that part of the frame, on every track under it.
For one clip, **Change only this part** on the clip itself is quicker; the layer is for several
clips at once or a second area. To blur a face, a number plate or a serial number: Shape ▾ → Adjustment layer, give it
some **Blur**, then give it an **Ellipse** mask over the spot with a little **Soft edge**. The same
works for brightening one corner or darkening the edges.

The AI can do all of this: "put the light leak on Screen", "blur the serial number on the receiver".

### A mask that moves: following something

A mask can be in one place at one moment and in another place later, and glide in between. That
is how a blur follows a face, a number plate or a serial number as it moves through the shot.

![A mask half way between the two moments it was placed at; the diamonds on the clip are those moments](docs/mask-moving.png)

1. Give the clip (or an adjustment layer with some Blur) a mask and put it over the thing.
2. In the Mask section press **Make it move over time**. The mask is remembered where it is, at
   the playhead.
3. Move the playhead to a later moment, then **drag the mask in the picture** to where the thing
   is now (resize it too if the thing got bigger or smaller). That place is remembered as well.
4. Repeat for as many moments as the movement needs: few for something that moves steadily, more
   where it changes direction. In between, the mask glides from one place to the next.

- The Mask section says **Moves over time · N moments**, and each moment is a small diamond on
  the clip in the timeline.
- Moving the mask at a moment that already has a diamond changes that moment.
- The sliders work the same way while the mask moves: they change it at the playhead. The **◇**
  next to a slider animates just that one setting (soft edge and turn can change over time too).
- **Stop moving** forgets the moments and leaves the mask as it is at the playhead.
- A drawn or pen shape moves and grows as a whole.
- Trimming, splitting and changing the speed of the clip keep the movement on the same footage.
- The AI can do it: "keep the blur on the licence plate as the car turns". It looks at the
  frame at a few moments and places the mask at each.

Not in yet: the editor finding and following the thing by itself (tracking). You place the mask at
the moments that matter; the editor moves it in between.

### Drawing a mask yourself

There are two ways, side by side in the Mask section: **Draw…** places the corners one click at a
time (best for straight edges), and **Pen…** draws the outline freehand in one stroke (best for
round and uneven things).

![A mask drawn with the pen in one stroke](docs/mask-pen.png)

- **Pen…:** hold the mouse button down in the picture, draw around the part you want to keep, and
  let go. The shape closes itself, its line is smoothed, and it is left with a handful of dots
  (not the hundreds of points your hand made) that you can drag afterwards like any drawn mask.
  A click or a tiny stroke does nothing, so you can try again; Esc leaves the pen.

![A mask drawn by hand: four corners, each a dot you can drag](docs/mask-drawn.png)

- In the Mask section press **Draw…**, then **click in the picture** to place the corners of the
  shape, one after the other. **Click the first corner again** (the bigger white dot), or press
  **Enter**, to finish. **Backspace** takes the last corner back; **Esc** cancels.
- Afterwards, with **Move mask in picture** on: **drag a dot** to move that corner, **drag inside
  the shape** to move all of it, **Alt+click a dot** to take that corner away.
- **Smooth** rounds the corners off into curves. **Soft edge** and **Invert** work as on the
  other shapes. **Draw…** again starts a new shape.
- A drawn mask on an adjustment layer keeps the change inside the shape you drew.

Not in yet: adding a corner in the middle of a drawn shape (draw it again for now), and more
than one mask on a clip.

## Working with the AI

- **Notes on a frame.** Stop on a frame, press **N** (or the **◯ Note** button), drag on the picture to
  circle what is wrong, type what should change, press Enter. Notes show as yellow pins on the ruler
  and in the **Notes** tab. The AI gets each note with its time and a picture of the frame with your
  circle on it, fixes it, and writes a reply under the note. Click **Done** when you are happy.
- **Rules for every video: notes that stick.** A note is about one moment of one video. When what
  you are saying holds for every video ("captions are always yellow", "never cut the breath before
  a sentence"), tick **Remember for every video** next to **Save note**, or press **Remember** on a
  note you already wrote. Its words are then kept as a rule, and the AI is handed your rules every
  time it works in the editor, on any project, so you do not have to say it again. The list is at
  the top of the **Notes** tab: type a new rule into the box there, click a rule to change its
  words, untick it to switch it off for a while, **×** takes it away. You can also just tell the AI
  "from now on, always ..." and it writes the rule down for you. Rules belong to the editor on this
  computer (the file `user/rules.json`), not to a project: they come along when you move the
  editor's folder, and a project someone sends you cannot bring rules of its own. They do nothing
  without an AI, and every rule is read each time, so keep the list short and plain.
- **Handing notes to an AI: all together, when you are ready.** At the top of the Working with AI
  panel, set **New notes go to** Claude Code or Codex. Then go through your edit and leave notes as
  you watch: each one is marked **waiting** and nothing starts yet. When you have been through it,
  press **Send notes** (in the Notes tab, or beside the **◯ Note** button under the picture; both
  say how many are waiting). The editor starts that AI in the background and hands it the whole
  list. It reads every note and the whole timeline first, then works through them, so it does not
  polish a part that another note asks it to cut, and the edit does not change under you while you
  are still watching. No chat needs to be open. You see each step in the panel, each reply lands
  under its note, and **Stop** ends a run.
  - **One note by itself:** **Send only this one** under a waiting note.
  - **Each note at once instead:** set **Send them** (under New notes go to) to *each one right
    away*; then saving a note starts the AI the moment you save it, as the editor used to.
  - **No answer came back** (the AI was stopped, or could not finish): the note says *sent, no
    answer yet*, and **Send again** at the top of the Notes tab hands those over once more.
  - Notes sent while the AI is busy go next. Every run uses tokens from that AI's plan (the panel
    shows how many); one run for five notes costs less than five runs. Set New notes go to
    "nobody" to keep notes for yourself.
  - The editor finds Claude Code and Codex by itself (a normal install, or the copy inside the Claude
    or Codex desktop app). Each must be signed in once; if it isn't, the panel shows a **Sign in** button.
  - The AI started this way can only use the editor's own tools. It cannot run commands or change
    files on the computer.
- **From a chat instead.** In a Claude Code or Codex chat you can still say "check my notes", or
  "watch my notes" to keep that chat watching; while it watches, **Send notes** hands them to the
  chat (or each note goes to it as you save it, with *each one right away*).
- **An edit the AI made in the chat, brought into the editor.** An AI can cut a video by itself in
  a chat, in code, and add effects there that the editor does not have: a flare, a light leak,
  sparks. When you then say "bring this edit into the editor", it rebuilds the cut from your
  footage and brings the effects along without being asked:
  - what the editor has itself (color, blur, speed, fades, transitions, titles, masks) is set with
    the editor's own controls, so you can change it afterwards;
  - an effect that lies over the picture becomes **a clip of its own on a track above the
    footage**. The AI makes a small video file of just that effect, usually on black, and sets the
    clip's blend mode to Screen so the black disappears (see
    [Blend modes and masks](#blend-modes-and-masks)). You can move it, trim it, fade it or switch
    it off like any other clip. The files are listed in the Media tab's folder **Effects**;
  - only an effect that bends the footage itself and that the editor has no control for (a warp)
    is made into a new file of that one clip, and the AI tells you which clips those are.

  The effect files belong to the project from then on: keep them with it (Package Project copies
  them along). An effect file you bought or made yourself is laid over the picture the same way:
  drag it to a track above your footage and choose its blend mode in the Clip tab.
- **Working with AI panel** (right side). Every step the AI takes shows up here in plain words. When
  it is unsure it asks you a question at the top of this panel (the taskbar button blinks); click an
  answer or type your own.
- **Token count** (bottom of that panel). A rough count of what the editor has sent to the AI since
  you opened it: project data and pictures. The AI's own thinking and replies are not in this number,
  so real usage is higher.

### Connecting Claude Code or Codex

<!-- workshop -->
- **Claude Code:** start it in the editor's folder. It picks up `.mcp.json` and asks once to
  allow the `vedit` tools. Then say things like "look at my notes and fix them".
- **Codex:** add this to `%USERPROFILE%\.codex\config.toml` (change the path if the folder moves):

  ```toml
  [mcp_servers.vedit]
  command = "node"
  args = ["C:\\Users\\<you>\\Documents\\Kumi Studio\\tools\\vedit-mcp.mjs"]
  ```

Both need Node.js installed (nodejs.org, LTS).

With the **packaged copy** (see "Giving the editor to someone else" below) Node.js is not needed:
the editor's own program runs the tools. Put this in a file named `.mcp.json` in the folder you
start Claude Code in, with the place of your copy filled in (two backslashes for each one):
<!-- /workshop -->
<!-- packaged
This part is for working from a chat of your own. Node.js is not needed: the editor's own program
runs the tools.

**Claude Code:** put the lines below in a file named `.mcp.json` in the folder you start Claude
Code in, with the place of your copy filled in (two backslashes for each one). Claude Code asks
once to allow the `vedit` tools; then say things like "look at my notes and fix them".
-->

```json
{
  "mcpServers": {
    "vedit": {
      "command": "D:\\Kumi Studio\\Kumi Studio.exe",
      "args": ["D:\\Kumi Studio\\resources\\tools\\vedit-mcp.mjs"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

**The Claude desktop app** (every chat in it at once): the same entry goes into the app's own
list of local connections, the `mcpServers` part of its `claude_desktop_config.json` (in the app:
Settings → Developer → Edit Config). Then quit Claude fully and open it again.
<!-- workshop -->
If Node.js is on the PC, `node.exe` can be the command instead of `Kumi Studio.exe` (leave `env`
out): the program file is then not held open while Claude runs, so the packaged copy can be made
again.
<!-- /workshop -->
<!-- packaged

**Codex:** the same three things go into `%USERPROFILE%\.codex\config.toml` (single quotes, so the
backslashes stay single):

```toml
[mcp_servers.vedit]
command = 'D:\Kumi Studio\Kumi Studio.exe'
args = ['D:\Kumi Studio\resources\tools\vedit-mcp.mjs']
env = { ELECTRON_RUN_AS_NODE = "1" }
```
-->

**The regular ChatGPT chat cannot be connected.** The editor's tools are a small program on your
own computer, and that chat has no place to add one (tried on the Plus plan, December 2026). With
a ChatGPT plan, use Codex instead: it is connected as described above.

The first thing to say to a chat that has just been connected: which folder the footage is in
and what the video is for. A new project is empty, and the AI brings the footage in itself.

The helper inside the editor (**New notes go to**) needs none of this: it sets itself up.

## Free software: what you may do with it

The editor is **free software** under the GNU General Public License, version 3 or later.

- You may use it for anything, copy it, change it and pass it on, for free.
- Whoever passes on a changed version passes on its source too, so it stays free for the next person.
- It comes with no warranty.
- **Your videos and your project files are yours alone.** The licence is about the program, not about what you make with it.

It reads, converts and exports video and sound with **FFmpeg** (ffmpeg.org), a separate program
under the same licence, and turns speech into text with whisper.cpp and OpenAI's Whisper model.
FFmpeg's source code for the build inside the editor (`ffmpeg-6.1.1.tar.xz`) is offered next to
every download of the editor, as that licence asks.
<!-- packaged
The full licence texts, and the list of everyone whose work is in this copy, are in the
`licenses` folder: start with `THIRD-PARTY.txt`. The same is at the bottom of **Help** (F1).

The editor lives at {HOME}: newer copies are there under "Releases", next to FFmpeg's source;
the editor's own source code is there too, and "Issues" is the place to say that something does
not work.
-->
<!-- workshop -->
The licence text is `LICENSE` in this folder; whose work is in a packaged copy, and under
which licence, is `packaging/THIRD-PARTY.txt`. The same is at the bottom of **Help** (F1).
<!-- /workshop -->

## Taking a project home on a USB drive

1. **Package Project…** → pick the USB drive. It copies the project and every clip it uses into one
   folder: `Footage`, `Audio`, `Graphics`, `Captions`, `Exports`, `Notes`. Nothing is moved or deleted.
2. At home, open the `.vedit` file inside that folder. Nothing needs relinking.
3. If you open a project whose footage isn't where it was, the app says which files are offline and
   offers **Find missing media…**. It never relinks on its own: you pick a folder to search, check
   what it found, and confirm.

<!-- packaged
## Taking the editor to another PC

Copy the whole folder this guide came in to a USB drive and double-click `Kumi Studio.exe` on
the other PC (Windows 10 or 11, 64-bit). Nothing has to be installed there. Your own styles,
shortcuts, presets and LUTs are in its `user` folder, so they come along.

## Putting a newer copy in place of this one

There is nothing to set up again. Your projects are files of their own and are not touched.

1. Close the editor. Rename this folder, for example to `Kumi Studio old`.
2. Unzip the newer copy to the same place, under the same name as before.
3. Copy the `user` folder from the old folder into the new one (say yes to replacing). That is
   where your own styles (title, caption and video styles), shortcuts, presets, templates, LUTs and rules for the AI are.
4. Start it. When all is well, delete the old folder.

Because the folder has the same name in the same place, a Claude Code or Codex that was
connected stays connected, and a shortcut or taskbar pin still works. Previews, lighter copies
and the version history are kept elsewhere on the PC and stay as they are.

**If your old copy was still called "Video Editor":** that was this editor's name until it
became Kumi Studio. The steps are the same, with three differences. The new folder has a new
name, so do not rename it to the old one. Close the old editor before you start Kumi Studio
for the first time: it then takes over your settings, your list of recent projects, the
version history and the previews by itself (if the old one was open, nothing is taken over).
And a Claude Code or Codex that was connected to the old folder has to be connected again, to
the new one, as described under "Connecting Claude Code or Codex".

**If an AI chat used to open the editor for you** (from the Claude desktop app, for one):
until this version, an editor that was started that way kept its settings, its recent
projects and its version history in a place of that app's own, apart from those of an editor
you started yourself. Now the editor uses the one place, `%APPDATA%\Kumi Studio`, however it
is started. The first time it starts with no other editor open it brings the two together:
the recent lists and each project's versions become one, and where both had a setting, the
one from the place you used last stays (the other is kept there in a folder "set aside").

## Good to know about this copy

- **Drop a `.vedit` file onto `Kumi Studio.exe`** and it opens that project.
- **One editor at a time.** Starting it a second time brings the open editor to the front (and
  opens the project you dropped, after asking about unsaved changes).
- **Giving it to someone else.** Pass on the zip you downloaded. Your own folder also holds what
  you saved in `user` (styles, shortcuts, presets, LUTs); empty that folder first if you pass
  the folder on instead.
- **Windows may warn about it.** A copy that came over the internet shows a blue "Windows
  protected your PC" box the first time (More info → Run anyway), because the program is not
  signed. A copy from a USB drive usually does not.

Not in yet: a setup program (Start menu entry, uninstaller, `.vedit` files opening on a
double click), a signature, and a Mac version.
-->
<!-- workshop -->
## Building it from the source

You only need this to change the editor. To use it, take the download.

1. Install **Node.js** (the LTS version) from nodejs.org.
2. In the editor's folder run `npm install` (it fetches Electron and FFmpeg, a few hundred MB),
   then `node packaging/get-ffprobe.mjs` once (one 88 MB download, of which it keeps
   `ffprobe.exe`, from the same FFmpeg build).
3. Double-click **Start Kumi Studio.cmd**: it builds the editor and starts it. By hand that is
   `npm run build`, then `node_modules\electron\dist\electron.exe .`
   (On a first run the script does step 2's `npm install` itself. If the program the editor
   runs in, Electron, did not arrive with it, the script fetches it once more, and says what
   to do when that fails too.)
4. **Speech to text** is the one part that is not in the source (the engine and its model are
   about 480 MB). Copy the folder `resources\tools\whisper` from a downloaded copy to
   `tools\whisper` here. Everything else works without it.
5. `npm run typecheck` checks the code. `node tests/run.mjs` runs every test suite in a
   separate test copy of the editor, beside whatever you have open (about half an hour);
   `node tests/run.mjs trim-test` runs one.

`AGENTS.md` says how the editor is put together inside, part by part. It is written for people
and for AI coding agents alike: if you work on the editor with Claude Code or Codex, they read it
by themselves. Problems, ideas and changes are welcome as issues and pull requests.

## Taking the editor itself home

Copy this whole folder (about 1.4 GB: the bundled Electron, ffmpeg and the speech engine) to the
USB drive and double-click `Start Kumi Studio.cmd` on the home PC (Windows 64-bit). It runs as-is.
To keep building the editor at home with Claude or Codex, also install Node.js LTS from nodejs.org.

## Giving the editor to someone else: the packaged copy

The folder above is the workshop: it holds the editor's source and everything used to build it.
For another person, or a PC where you only want to edit, make the **packaged copy**:

```
node packaging/make-app.mjs --zip
```

That writes `dist/Kumi Studio/` (one folder with **Kumi Studio.exe** in it) and a zip of it.

- **It runs on any Windows 10 or 11 PC (64-bit) with nothing else installed.** No Node.js, no
  setup, no internet: unzip, double-click `Kumi Studio.exe`. `READ ME FIRST.txt` in the folder
  says the same in plain words for the person who gets it.
- **Nothing is downloaded to make it.** It is put together from what is already in this folder.
- **Size:** about 1 GB with the speech engine (captions from speech, the transcript), about
  500 MB with `--no-speech`. Without it, the Captions and Transcript tabs say where its folder
  belongs; everything else works.
- **It is the editor without an AI.** Claude Code or Codex are an extra the other person can
  add: if one is on their PC, **New notes go to** in the Working with AI panel finds it.
- **Its `user` folder starts empty.** Your own styles, shortcuts, presets and LUTs are not
  handed out. What the other person saves goes into that folder and travels with it.
- **Making it again keeps what you saved in it.** If you use the packaged copy yourself and
  save styles, shortcuts, presets or LUTs there, running `make-app` again puts them back into
  the new copy. They are never put into the zip.
- **Drop a `.vedit` file onto `Kumi Studio.exe`** and it opens that project.
- **One editor at a time.** Starting it a second time brings the open editor to the front (and
  opens the project you dropped, after asking about unsaved changes). On your own PC the
  packaged copy and the workshop copy count as the same editor: they share previews, history
  and settings in `%APPDATA%\Kumi Studio`, and only one of them can be open.
- **Windows may warn about it.** A copy that came over the internet shows a blue "Windows
  protected your PC" box the first time (More info → Run anyway), because the program is not
  signed. A copy from a USB drive usually does not.

Not in yet: a setup program (Start menu entry, uninstaller, `.vedit` files opening on a
double click), a signature, and a Mac version (it would have to be made on a Mac).
<!-- /workshop -->
