// Release notes shown inside the app ("What's new"). Newest first. Add one block for every update.
//   id     unique; the notes open by themselves once when the newest id has not been seen on this tablet
//   added / fixed / soon   plain sentences for the person using the app
//   test   things we would like tried on the real tablet; the answers go in a report only when Send is tapped
// This file is also used in the public web copy: never put names, places or words from a report in it.
window.LCANotes = [
  {
    id: '2026-12-30',
    title: 'The big wish list update',
    added: [
      '🎞 Trailer maker: open a movie, tap Trailer, and the app picks the clips for you.',
      '📁 Series: tap "Series" on a movie to put it in one, then "+ New episode" to add more.',
      '📜 Credits page: a ready-made page. Just fill in the names. It can roll like a real movie.',
      '🌗 Fade in and Fade out for any clip (Clip tab). The sound fades too.',
      '🔤 10 different fonts for titles, credits, banners and speech bubbles.',
      '🤏 Pinch to zoom with two fingers, while filming and on clips and stickers.',
      '⛶ Full screen button next to the play bar.',
      '⏱ Time lapse has its own button now.',
      '🐶 55 real recorded sounds: animals, people, doors, weather, cars and more.',
      '✨ Moving titles, a 3-2-1 countdown, and new filters: Wide screen, VHS tape and Security camera.',
      '↩ Undo button for when something goes wrong.',
      '✏ Banners and bubbles can be changed after you add them.'
    ],
    fixed: [
      'A banner label you typed no longer turns into SPORTS.',
      'Sounds and music should stay in time with the picture.',
      'Videos and photos from the tablet: the app now copies them in first, and tells you what is wrong if one will not open.',
      '"Save movie" is now called "Save to gallery", and you can watch the movie right after saving.'
    ],
    soon: [],
    test: [
      { id: 'sound', ask: 'Play a movie with a banner and music. Does the sound match the picture?' },
      { id: 'import', ask: 'Tap "From tablet" and add a video. Does it show up?' },
      { id: 'slides', ask: 'Make a slideshow with a few photos. Do they all show?' },
      { id: 'pinch', ask: 'Pinch with two fingers while filming. Does it zoom?' },
      { id: 'full', ask: 'Play a movie in full screen. Is it smooth?' },
      { id: 'gallery', ask: 'Save a movie to the gallery. Can you find it in the photo or video app?' }
    ]
  }
];
