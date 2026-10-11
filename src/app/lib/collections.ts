import type { MovieCollection, MediaItem, MediaDetails } from '../types.js';

/**
 * Curated franchise collections with verified TMDB artwork.
 * All poster/backdrop paths below were validated against image.tmdb.org —
 * do not invent hashes here; every path must resolve to a real TMDB asset.
 */
export const TOP_MOVIE_COLLECTIONS: MovieCollection[] = [
  {
    id: 'tmdb-collection-1241',
    collectionId: 1241,
    title: 'Harry Potter Collection',
    overview: 'The complete 8-film Harry Potter saga, following Harry Potter\'s journey at Hogwarts School of Witchcraft and Wizardry as he faces Lord Voldemort.',
    poster: 'https://image.tmdb.org/t/p/w500/eVPs2Y0LyvTLZn6AP5Z6O2rtiGB.jpg',
    banner: 'https://image.tmdb.org/t/p/w1280/4gV0rKUjB1nLUdZB4zIltLvNZZr.jpg',
    rating: 8.8,
    partsCount: 8,
    parts: [
      {
        id: 'tmdb-671',
        title: 'Harry Potter and the Philosopher\'s Stone',
        poster: 'https://image.tmdb.org/t/p/w500/wuMc08IPKEatf9rnMNXvIDxqP4W.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/lvOLivVeX3DVVcwfVkxKf0R22D8.jpg',
        year: 2001,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.9,
        overview: 'Harry Potter discovers he is a wizard on his 11th birthday and attends Hogwarts School of Witchcraft and Wizardry.',
        genre: ['Adventure', 'Fantasy', 'Family']
      },
      {
        id: 'tmdb-672',
        title: 'Harry Potter and the Chamber of Secrets',
        poster: 'https://image.tmdb.org/t/p/w500/sdEOH0992YZ0QSxgXNIGLq1ToUi.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/zuYEvft5fuzBDOeq4ClYpiu9LlO.jpg',
        year: 2002,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.7,
        overview: 'Harry returns to Hogwarts for his second year, where a mysterious monster attacks muggle-born students.',
        genre: ['Adventure', 'Fantasy', 'Family']
      },
      {
        id: 'tmdb-673',
        title: 'Harry Potter and the Prisoner of Azkaban',
        poster: 'https://image.tmdb.org/t/p/w500/aWxwnYoe8p2d2fcxOqtvAtJ72Rw.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/htmYEfH7TQgzsXHCnNXxmoYKQtL.jpg',
        year: 2004,
        type: 'movie',
        provider: 'tmdb',
        rating: 8,
        overview: 'Harry\'s third year at Hogwarts is overshadowed by Sirius Black\'s escape from the wizard prison, Azkaban.',
        genre: ['Adventure', 'Fantasy', 'Family']
      },
      {
        id: 'tmdb-674',
        title: 'Harry Potter and the Goblet of Fire',
        poster: 'https://image.tmdb.org/t/p/w500/fECBtHlr0RB3foNHDiCBXeg9Bv9.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/cClWTo3ftVXvV1sF8vlLuWfnlph.jpg',
        year: 2005,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.8,
        overview: 'Harry finds himself mysteriously selected as a competitor in the dangerous Triwizard Tournament.',
        genre: ['Adventure', 'Fantasy', 'Family']
      },
      {
        id: 'tmdb-675',
        title: 'Harry Potter and the Order of the Phoenix',
        poster: 'https://image.tmdb.org/t/p/w500/5aOyriWkPec0zUDxmHFP9qMmBaj.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/9svsJni0pNROt53QBEj9JqZMuEK.jpg',
        year: 2007,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.7,
        overview: 'With the Ministry of Magic denying Lord Voldemort\'s return, Harry secretly trains a group of students named Dumbledore\'s Army.',
        genre: ['Adventure', 'Fantasy', 'Family']
      },
      {
        id: 'tmdb-767',
        title: 'Harry Potter and the Half-Blood Prince',
        poster: 'https://image.tmdb.org/t/p/w500/z7uo9zmQdQwU5ZJHFpv2Upl30i1.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/mITJS77BV4TSqdFB5FPGBc7JKXj.jpg',
        year: 2009,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.7,
        overview: 'As Lord Voldemort tightens his grip on both the Muggle and wizarding worlds, Harry and Dumbledore search for the key to unlock Voldemort\'s defenses.',
        genre: ['Adventure', 'Fantasy', 'Family']
      },
      {
        id: 'tmdb-12444',
        title: 'Harry Potter and the Deathly Hallows: Part 1',
        poster: 'https://image.tmdb.org/t/p/w500/iGoXIpQb7Pot00EEdwpwPajheZ5.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/5i2QAYnbN5vOZUUolLPYHTb9spe.jpg',
        year: 2010,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.7,
        overview: 'Harry, Ron, and Hermione race against time to destroy the Horcruxes and uncover the secret of the three Deathly Hallows.',
        genre: ['Adventure', 'Fantasy', 'Family']
      },
      {
        id: 'tmdb-12445',
        title: 'Harry Potter and the Deathly Hallows: Part 2',
        poster: 'https://image.tmdb.org/t/p/w500/c54HpQmuwXjHq2C9wmoACjxoom3.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/eKUk4oN4ucwnLJml7wRnjuB9AQH.jpg',
        year: 2011,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.1,
        overview: 'The battle between the good and evil forces of the wizarding world escalates into an all-out war at Hogwarts.',
        genre: ['Adventure', 'Fantasy', 'Family']
      }
    ]
  },
  {
    id: 'tmdb-collection-86311',
    collectionId: 86311,
    title: 'The Avengers Collection',
    overview: 'Earth\'s mightiest heroes assemble to defend humanity from cosmic threats, Ultron, and Thanos in Marvel\'s iconic saga.',
    poster: 'https://image.tmdb.org/t/p/w500/yFSIUVTCvgYrpalUktulvk3Gi5Y.jpg',
    banner: 'https://image.tmdb.org/t/p/w1280/2UNUv4NJdC36E5myDHACBJ99EwL.jpg',
    rating: 8.5,
    partsCount: 4,
    parts: [
      {
        id: 'tmdb-24428',
        title: 'The Avengers',
        poster: 'https://image.tmdb.org/t/p/w500/RYMX2wcKCBAr24UyPD7xwmjaTn.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/9BBTo63ANSmhC4e6r62OJFuK2GL.jpg',
        year: 2012,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.7,
        overview: 'When Loki poses a global threat, Nick Fury recruits Iron Man, Captain America, Thor, Hulk, Black Widow and Hawkeye to assemble as the Avengers.',
        genre: ['Action', 'Science Fiction', 'Adventure']
      },
      {
        id: 'tmdb-99861',
        title: 'Avengers: Age of Ultron',
        poster: 'https://image.tmdb.org/t/p/w500/4ssDuvEDkSArWEdyBl2X5EHvYKU.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/kIBK5SKwgqIIuRKhhWrJn3XkbPq.jpg',
        year: 2015,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.3,
        overview: 'When Tony Stark tries to jumpstart a dormant peacekeeping program, things go awry and the Avengers must stop the villainous Ultron.',
        genre: ['Action', 'Science Fiction', 'Adventure']
      },
      {
        id: 'tmdb-299536',
        title: 'Avengers: Infinity War',
        poster: 'https://image.tmdb.org/t/p/w500/7WsyChQLEftFiDOVTGkv3hFpyyt.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/mDfJG3LC3Dqb67AZ52x3Z0jU0uB.jpg',
        year: 2018,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.2,
        overview: 'The Avengers and their allies must be willing to sacrifice all in an attempt to defeat the powerful Thanos before his blitz of devastation.',
        genre: ['Action', 'Science Fiction', 'Adventure']
      },
      {
        id: 'tmdb-299534',
        title: 'Avengers: Endgame',
        poster: 'https://image.tmdb.org/t/p/w500/ulzhLuWrPK07P1YkdWQLZnQh1JL.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
        year: 2019,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.2,
        overview: 'After the devastating events of Infinity War, the universe is in ruins. With the help of remaining allies, the Avengers assemble once more.',
        genre: ['Action', 'Science Fiction', 'Adventure']
      }
    ]
  },
  {
    id: 'tmdb-collection-10',
    collectionId: 10,
    title: 'Star Wars Collection',
    overview: 'The epic space opera saga spanning generations of the Skywalker family and the struggle between the Light and Dark sides of the Force.',
    poster: 'https://image.tmdb.org/t/p/w500/pWVLFh4OuejTpUaDQbB1C4zoS2p.jpg',
    banner: 'https://image.tmdb.org/t/p/w1280/iY2ujEY2m68OTTlPFTiHub9joHS.jpg',
    rating: 8.6,
    partsCount: 9,
    parts: [
      {
        id: 'tmdb-11',
        title: 'Star Wars',
        poster: 'https://image.tmdb.org/t/p/w500/fai0rspsNeJCS69wHNjOdWxcI7P.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/zqkmTXzjkAgXmEWLRsY4UpTWCeo.jpg',
        year: 1977,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.2,
        overview: 'Luke Skywalker joins forces with a Jedi Knight, a cocky pilot, a Wookiee and two droids to save the galaxy from the Empire.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-1891',
        title: 'The Empire Strikes Back',
        poster: 'https://image.tmdb.org/t/p/w500/nNAeTmF4CtdSgMDplXTDPOpYzsX.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/k9pshruhCpJAdH9RaGJO6jaWQ4X.jpg',
        year: 1980,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.4,
        overview: 'After the Rebels are brutally overpowered by the Empire, Luke Skywalker begins Jedi training with Yoda while his friends are pursued by Darth Vader.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-1892',
        title: 'Return of the Jedi',
        poster: 'https://image.tmdb.org/t/p/w500/jQYlydvHm3kUix1f8prMucrplhm.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/ziECpBRIyclmBNaFSWlvCfsKbMD.jpg',
        year: 1983,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.9,
        overview: 'Luke Skywalker attempts to bring his father back to the light side while the Rebel Alliance plans an all-out attack on the second Death Star.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-1893',
        title: 'Star Wars: Episode I - The Phantom Menace',
        poster: 'https://image.tmdb.org/t/p/w500/6wkfovpn7Eq8dYNKaG5PY3q2oq6.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/3TeGmKJfkik1D1rIoqGb1aR4k9c.jpg',
        year: 1999,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.6,
        overview: 'Two Jedi escape a hostile blockade and encounter a young boy who may bring balance to the Force.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-1894',
        title: 'Star Wars: Episode II - Attack of the Clones',
        poster: 'https://image.tmdb.org/t/p/w500/oZNPzxqM2s5DyVWab09NTQScDQt.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/cxvr2IOTwHcQa3EqMoQ8RHCkqBG.jpg',
        year: 2002,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.6,
        overview: 'Ten years after the invasion of Naboo, Anakin Skywalker shares a forbidden romance with Padmé Amidala while Obi-Wan investigates a separatist plot.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-1895',
        title: 'Star Wars: Episode III - Revenge of the Sith',
        poster: 'https://image.tmdb.org/t/p/w500/xfSAoBEm9MNBjmlNcDYLvLSMlnq.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/5vDuLrjJXFS9PTF7Q1xzobmYKR9.jpg',
        year: 2005,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.5,
        overview: 'Anakin Skywalker falls under the sway of Supreme Chancellor Palpatine and turns to the dark side, becoming Darth Vader.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-140607',
        title: 'Star Wars: The Force Awakens',
        poster: 'https://image.tmdb.org/t/p/w500/wqnLdwVXoBjKibFRR5U3y0aDUhs.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/8BTsTfln4jlQrLXUBquXJ0ASQy9.jpg',
        year: 2015,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.2,
        overview: 'As a new threat to the galaxy rises, Rey, a desert scavenger, and Finn, an ex-stormtrooper, join Han Solo and Chewbacca to search for Luke Skywalker.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-181808',
        title: 'Star Wars: The Last Jedi',
        poster: 'https://image.tmdb.org/t/p/w500/kOVEVeg59E0wsnXmF9nrh6OmWII.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/5Iw7zQTHVRBOYpA0V6z0yypOPZh.jpg',
        year: 2017,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.7,
        overview: 'Rey seeks out Luke Skywalker to learn the ways of the Force while the Resistance flees the pursuing First Order fleet.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-181812',
        title: 'Star Wars: The Rise of Skywalker',
        poster: 'https://image.tmdb.org/t/p/w500/db32LaOibwEliAmSL2jjDF6oDdj.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/auJKGst3vXpJozHZh4nMFs0xWIU.jpg',
        year: 2019,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.2,
        overview: 'The Resistance faces the First Order once more as Rey, Finn and Poe confront the returned Emperor Palpatine.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      }
    ]
  },
  {
    id: 'tmdb-collection-119',
    collectionId: 119,
    title: 'The Lord of the Rings Collection',
    overview: 'Frodo Baggins and the Fellowship embark on a perilous quest to destroy the One Ring in the fires of Mount Doom.',
    poster: 'https://image.tmdb.org/t/p/w500/oENY593nKRVL2PnxXsMtlh8izb4.jpg',
    banner: 'https://image.tmdb.org/t/p/w1280/bccR2CGTWVVSZAG0yqmy3DIvhTX.jpg',
    rating: 8.9,
    partsCount: 3,
    parts: [
      {
        id: 'tmdb-120',
        title: 'The Lord of the Rings: The Fellowship of the Ring',
        poster: 'https://image.tmdb.org/t/p/w500/6oom5QYQ2yQTMJIbnvbkBL9cHo6.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/z51Wzj94hvAIsWfknifKTqKJRwp.jpg',
        year: 2001,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.4,
        overview: 'Young hobbit Frodo Baggins inherits a ring with immense power and sets off on a journey with eight companions to destroy it.',
        genre: ['Adventure', 'Fantasy', 'Action']
      },
      {
        id: 'tmdb-121',
        title: 'The Lord of the Rings: The Two Towers',
        poster: 'https://image.tmdb.org/t/p/w500/5VTN0pR8gcqV3EPUHHfMGnJYN9L.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/6G73mNyooWAEQTpckPSnFxFoNmc.jpg',
        year: 2002,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.4,
        overview: 'Frodo and Sam continue their journey to Mordor with Gollum, while Aragorn, Legolas and Gimli defend Rohan.',
        genre: ['Adventure', 'Fantasy', 'Action']
      },
      {
        id: 'tmdb-122',
        title: 'The Lord of the Rings: The Return of the King',
        poster: 'https://image.tmdb.org/t/p/w500/rCzpDGLbOoPwLjy3OAm5NUPOTrC.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/2u7zbn8EudG6kLlBzUYqP8RyFU4.jpg',
        year: 2003,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.5,
        overview: 'Gandalf and Aragorn lead the World of Men against Sauron\'s army to draw his gaze from Frodo and Sam as they approach Mount Doom.',
        genre: ['Adventure', 'Fantasy', 'Action']
      }
    ]
  },
  {
    id: 'tmdb-collection-9485',
    collectionId: 9485,
    title: 'The Fast and the Furious Collection',
    overview: 'High-octane street racing, daring heists, and unbreakable family bonds across the blockbuster saga.',
    poster: 'https://image.tmdb.org/t/p/w500/zOCnMPoUxgJK1RFPfN4PcnT16gr.jpg',
    banner: 'https://image.tmdb.org/t/p/w1280/z5A5W3WYJc3UVEWljSGwdjDgQ0j.jpg',
    rating: 7.9,
    partsCount: 11,
    parts: [
      {
        id: 'tmdb-9799',
        title: 'The Fast and the Furious',
        poster: 'https://image.tmdb.org/t/p/w500/gqY0ITBgT7A82poL9jv851qdnIb.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/jY9ef5nqY4xIIMu3yzW3qamUCoi.jpg',
        year: 2001,
        type: 'movie',
        provider: 'tmdb',
        rating: 7,
        overview: 'Los Angeles police officer Brian O\'Conner must decide where his loyalty really lies when he becomes enamored with the street racing world he was sent undercover to destroy.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-584',
        title: '2 Fast 2 Furious',
        poster: 'https://image.tmdb.org/t/p/w500/6nDZExrDKIXvSAghsFKVFRVJuSf.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/90ooE5SbUEO0OVJHewNO7pgySb6.jpg',
        year: 2003,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.5,
        overview: 'Former cop Brian O\'Conner is called upon to bust a dangerous criminal and he recruits his childhood friend and street racer Roman Pearce.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-9615',
        title: 'The Fast and the Furious: Tokyo Drift',
        poster: 'https://image.tmdb.org/t/p/w500/46xqGOwHbh2TH2avWSw3SMXph4E.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/dMARcKLrv0T7kVJ4iQR3vqTTdtT.jpg',
        year: 2006,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.6,
        overview: 'A lone teenager becomes a major competitor in the world of drift racing after moving in with his father in Tokyo to avoid a jail sentence.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-13804',
        title: 'Fast & Furious',
        poster: 'https://image.tmdb.org/t/p/w500/lUtVoRukW7WNtUySwd8hWlByBds.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/25HepicRtrzZ3MVCqhfoxGDbHjw.jpg',
        year: 2009,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.7,
        overview: 'Brian O\'Conner, now working for the FBI in Los Angeles, teams up with Dominic Toretto to bring down a heroin importer by infiltrating his operation.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-51497',
        title: 'Fast Five',
        poster: 'https://image.tmdb.org/t/p/w500/gEfQjjQwY7fh5bI4GlG0RrBu7Pz.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/c1Q8jLoaruQ9m5lCrVlXOaJJtu7.jpg',
        year: 2011,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.2,
        overview: 'Dominic Toretto and his crew of street racers plan a massive heist in Rio de Janeiro while being hunted by federal agent Luke Hobbs.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-82992',
        title: 'Fast & Furious 6',
        poster: 'https://image.tmdb.org/t/p/w500/thSmnRdrzPBBospIOJjLZBReqzo.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/xDp29MSWa7O3ROC13r6dPTFnREJ.jpg',
        year: 2013,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.8,
        overview: 'Hobbs recruits Dom and his crew to take down a mercenary organization in exchange for full pardons.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-168259',
        title: 'Furious 7',
        poster: 'https://image.tmdb.org/t/p/w500/ktofZ9Htrjiy0P6LEowsDaxd3Ri.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/ehzI1mVcnHqB58NqPyQwpMqcVoz.jpg',
        year: 2015,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.2,
        overview: 'Deckard Shaw seeks revenge against the family, forcing Dom and the crew to stop a terrorist from obtaining a surveillance program.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-337339',
        title: 'The Fate of the Furious',
        poster: 'https://image.tmdb.org/t/p/w500/dImWM7GJqryWJO9LHa3XQ8DD5NH.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/3IJ8kG8i84PncXkSovu0PaZQfjM.jpg',
        year: 2017,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.8,
        overview: 'Dom is coerced into betraying his family by a cyberterrorist, and the crew must bring him home.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-384018',
        title: 'Fast & Furious Presents: Hobbs & Shaw',
        poster: 'https://image.tmdb.org/t/p/w500/qRyy2UmjC5ur9bDi3kpNNRCc5nc.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/hpgda6P9GutvdkDX5MUJ92QG9aj.jpg',
        year: 2019,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.8,
        overview: 'Hobbs and Shaw reluctantly team up to stop a genetically enhanced villain from unleashing a deadly virus.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-385128',
        title: 'F9',
        poster: 'https://image.tmdb.org/t/p/w500/deEmLILTPejEb6OGsXRJ5MCvyDW.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/xXHZeb1yhJvnSHPzZDqee0zfMb6.jpg',
        year: 2021,
        type: 'movie',
        provider: 'tmdb',
        rating: 7,
        overview: 'Dom faces his younger brother Jakob, a deadly assassin working with an old enemy, forcing the family back into action.',
        genre: ['Action', 'Crime', 'Thriller']
      },
      {
        id: 'tmdb-385687',
        title: 'Fast X',
        poster: 'https://image.tmdb.org/t/p/w500/fiVW06jE7z9YnO4trhaMEdclSiC.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/4XM8DUTQb3lhLemJC51Jx4a2EuA.jpg',
        year: 2023,
        type: 'movie',
        provider: 'tmdb',
        rating: 7,
        overview: 'Dom and his family are targeted by the vengeful son of drug kingpin Hernan Reyes.',
        genre: ['Action', 'Crime', 'Thriller']
      }
    ]
  },
  {
    id: 'tmdb-collection-404609',
    collectionId: 404609,
    title: 'John Wick Collection',
    overview: 'An ex-hitman comes out of retirement to track down the gangsters that took everything from him, triggering a global assassin conflict.',
    poster: 'https://image.tmdb.org/t/p/w500/sm7rZZivZm2NhJDucFf3gpfFdVt.jpg',
    banner: 'https://image.tmdb.org/t/p/w1280/fSwYa5q2xRkBoOOjueLpkLf3N1m.jpg',
    rating: 8.4,
    partsCount: 4,
    parts: [
      {
        id: 'tmdb-245891',
        title: 'John Wick',
        poster: 'https://image.tmdb.org/t/p/w500/wXqWR7dHncNRbxoEGybEy7QTe9h.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/ff2ti5DkA9UYLzyqhQfI2kZqEuh.jpg',
        year: 2014,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.5,
        overview: 'An ex-hitman comes out of retirement to track down the gangsters that killed his dog and took his car.',
        genre: ['Action', 'Thriller', 'Crime']
      },
      {
        id: 'tmdb-324552',
        title: 'John Wick: Chapter 2',
        poster: 'https://image.tmdb.org/t/p/w500/hXWBc0ioZP3cN4zCu6SN3YHXZVO.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/Aa9Lx6gotP0szl9tlt5SPCN08oF.jpg',
        year: 2017,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.3,
        overview: 'After returning to the criminal underworld to repay a debt, John Wick discovers that a large bounty has been put on his life.',
        genre: ['Action', 'Thriller', 'Crime']
      },
      {
        id: 'tmdb-458156',
        title: 'John Wick: Chapter 3 - Parabellum',
        poster: 'https://image.tmdb.org/t/p/w500/ziEuG1essDuWuC5lpWUaw1uXY2O.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/vVpEOvdxVBP2aV166j5Xlvb5Cdc.jpg',
        year: 2019,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.4,
        overview: 'John Wick is on the run after killing a member of the international assassins\' guild, and with a $14 million price tag on his head.',
        genre: ['Action', 'Thriller', 'Crime']
      },
      {
        id: 'tmdb-603692',
        title: 'John Wick: Chapter 4',
        poster: 'https://image.tmdb.org/t/p/w500/vZloFAK7NmvMGKE7VkF5UHaz0I.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/7I6VUdPj6tQECNHdviJkUHD2u89.jpg',
        year: 2023,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.7,
        overview: 'John Wick uncovers a path to defeating The High Table. But before he can earn his freedom, Wick must face off against a new enemy.',
        genre: ['Action', 'Thriller', 'Crime']
      }
    ]
  },
  {
    id: 'tmdb-collection-328',
    collectionId: 328,
    title: 'Jurassic Park Collection',
    overview: 'Cloned prehistoric dinosaurs run amok on Isla Nublar and across the world in Steven Spielberg\'s legendary franchise.',
    poster: 'https://image.tmdb.org/t/p/w500/qIm2nHXLpBBdMxi8dvfrnDkBUDh.jpg',
    banner: 'https://image.tmdb.org/t/p/w1280/njFixYzIxX8jsn6KMSEtAzi4avi.jpg',
    rating: 8.1,
    partsCount: 7,
    parts: [
      {
        id: 'tmdb-329',
        title: 'Jurassic Park',
        poster: 'https://image.tmdb.org/t/p/w500/d9mtMGQDLANKieb9PbD3yK7xxzo.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/4SyDTF02R5BepqSdQmOaNCHObzF.jpg',
        year: 1993,
        type: 'movie',
        provider: 'tmdb',
        rating: 8,
        overview: 'A pragmatic paleontologist visiting an almost complete theme park is tasked with protecting a couple of kids after a power failure causes the park\'s cloned dinosaurs to run loose.',
        genre: ['Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-330',
        title: 'The Lost World: Jurassic Park',
        poster: 'https://image.tmdb.org/t/p/w500/s4RkAQWI9hgzctXgNFos8sJUnXJ.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/A4rYaPdzgocCjQ0n9LUSYUxyvpS.jpg',
        year: 1997,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.6,
        overview: 'A research team is sent to the Jurassic Park Site B island to study the dinosaurs there, while another team attempts to capture them.',
        genre: ['Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-331',
        title: 'Jurassic Park III',
        poster: 'https://image.tmdb.org/t/p/w500/oQXj4NUfS3r3gHXtDOzcJgj1lLc.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/8v8x4vVbRgrsdU3M4drnD7HQbfe.jpg',
        year: 2001,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.2,
        overview: 'A decidedly odd couple with ulterior motives convinces Dr. Alan Grant to go to Isla Sorna, resulting in an unexpected landing and a struggle for survival.',
        genre: ['Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-135397',
        title: 'Jurassic World',
        poster: 'https://image.tmdb.org/t/p/w500/rhr4y79GpxQF9IsfJItRXVaoGs4.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/dF6FjTZzRTENfB4R17HDN20jLT2.jpg',
        year: 2015,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.7,
        overview: 'A new theme park, built on the original site of Jurassic Park, creates a genetically modified hybrid dinosaur, the Indominus Rex, which escapes containment.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-351286',
        title: 'Jurassic World: Fallen Kingdom',
        poster: 'https://image.tmdb.org/t/p/w500/x2Us3jR6ToMJjbcPbLimYoxf6xr.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/gBmrsugfWpiXRh13Vo3j0WW55qD.jpg',
        year: 2018,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.5,
        overview: 'Owen and Claire return to Isla Nublar to rescue the remaining dinosaurs from an erupting volcano, only to uncover a conspiracy.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-507086',
        title: 'Jurassic World Dominion',
        poster: 'https://image.tmdb.org/t/p/w500/jbAvCACjLf1ZG0unB2tdmx5HAf1.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/9hk5iiycq7ukRAAXQiJT9HZX3SX.jpg',
        year: 2022,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.6,
        overview: 'Dinosaurs now live alongside humans. Owen, Claire and the original Jurassic Park trio confront a new global threat.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      },
      {
        id: 'tmdb-1234821',
        title: 'Jurassic World Rebirth',
        poster: 'https://image.tmdb.org/t/p/w500/1RICxzeoNCAO5NpcRMIgg1XT6fm.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/zNriRTr0kWwyaXPzdg1EIxf0BWk.jpg',
        year: 2025,
        type: 'movie',
        provider: 'tmdb',
        rating: 6.3,
        overview: 'A covert team races to a forbidden island research facility to secure DNA that could save humanity.',
        genre: ['Action', 'Adventure', 'Science Fiction']
      }
    ]
  }
];

/**
 * Builds a details-style view model for a static collection so the details
 * route can serve collections even when the TMDB API key is missing or the
 * live request fails. Mirrors the shape produced by the live collection
 * branch of TMDBProvider.details().
 */
export function collectionToDetails(collection: MovieCollection): MediaDetails {
  const parts = collection.parts.slice().sort((a, b) => (a.year || 9999) - (b.year || 9999));
  return {
    id: collection.id,
    title: collection.title,
    logo: undefined,
    overview: collection.overview || 'Complete movie collection',
    poster: collection.poster,
    banner: collection.banner,
    rating: collection.rating,
    type: 'movie',
    provider: 'tmdb',
    genre: ['Movies Collection', 'Franchise', `${parts.length} Films`],
    recommendations: parts,
    runtime: parts.reduce((acc) => acc + 120, 0),
    castMembers: [],
    crewMembers: [],
    posters: parts.map((p) => p.poster).filter((p): p is string => Boolean(p)),
    backdrops: parts.map((p) => p.banner).filter((b): b is string => Boolean(b)),
    photos: parts.map((p) => p.banner).filter((b): b is string => Boolean(b)),
    videos: [],
  } as MediaDetails;
}

/**
 * Finds a matching MovieCollection for a given media item or title.
 */
export function findCollectionForMedia(media?: MediaItem | MediaDetails | null): MovieCollection | null {
  if (!media) return null;
  const rawId = media.id ? media.id.replace('tmdb-movie-', '').replace('tmdb-tv-', '').replace('tmdb-', '').replace('tmdb-collection-', '') : '';
  const titleLower = media.title ? media.title.toLowerCase().trim() : '';

  for (const collection of TOP_MOVIE_COLLECTIONS) {
    if (collection.id === media.id || String(collection.collectionId) === rawId) {
      return collection;
    }
    const hasPartMatch = collection.parts.some((part) => {
      const partRawId = part.id.replace('tmdb-movie-', '').replace('tmdb-tv-', '').replace('tmdb-', '');
      if (part.id === media.id || partRawId === rawId) return true;
      if (titleLower && part.title.toLowerCase().trim() === titleLower) return true;
      if (titleLower && (part.title.toLowerCase().includes(titleLower) || titleLower.includes(part.title.toLowerCase()))) return true;
      return false;
    });

    if (hasPartMatch) {
      return collection;
    }
  }

  if (titleLower) {
    for (const collection of TOP_MOVIE_COLLECTIONS) {
      const colName = collection.title.toLowerCase().replace(' collection', '').replace(' saga', '').trim();
      if (colName && titleLower.includes(colName)) {
        return collection;
      }
    }
  }

  return null;
}

/**
 * Detects if a search query or result items belong to a known movie collection franchise.
 */
export function detectCollectionInQuery(
  query: string,
  resultItems: MediaItem[] = []
): MovieCollection | null {
  const q = query.toLowerCase().trim();
  if (!q && resultItems.length === 0) return null;

  // Search by keyword mapping
  for (const collection of TOP_MOVIE_COLLECTIONS) {
    const colName = collection.title.toLowerCase();

    // Direct or partial title match in search query
    if (q && (colName.includes(q) || q.includes(colName.replace(' collection', '').trim()))) {
      return collection;
    }

    // Match franchise keywords
    const keywords = [
      'potter', 'harry', 'voldemort', 'hogwarts', 'philosopher', 'azkaban', 'goblet', 'hallows',
      'avenger', 'marvel', 'mcu', 'thano', 'infinity war', 'endgame',
      'star war', 'jedi', 'skywalker', 'vader', 'empire strikes',
      'lord of the ring', 'lotr', 'hobbit', 'frodo', 'fellowship', 'mordor',
      'fast and furious', 'fast & furious', 'toretto', 'tokyo drift', 'fast x',
      'spider-man', 'spiderman', 'peter parker', 'no way home',
      'john wick', 'baba yaga', 'keanu', 'wick',
      'jurassic', 'dinosaur', 'isla nublar'
    ];

    if (q && keywords.some((kw) => q.includes(kw) && colName.includes(kw.split(' ')[0]))) {
      return collection;
    }

    // Also check if multiple search result items match parts of this collection
    if (resultItems.length > 0) {
      const matchingParts = collection.parts.filter((part) =>
        resultItems.some(
          (res) =>
            res.title.toLowerCase() === part.title.toLowerCase() ||
            res.id === part.id
        )
      );
      if (matchingParts.length >= 2) {
        return collection;
      }
    }
  }

  return null;
}

/**
 * Returns MovieCollection items mapped as MediaItems so they can render
 * smoothly inside MultiStyleRow with type="collections".
 */
export function getCollectionAsMediaItems(): MediaItem[] {
  return TOP_MOVIE_COLLECTIONS.map((col) => ({
    id: col.id,
    provider: 'tmdb',
    title: col.title,
    poster: col.poster,
    banner: col.banner,
    overview: col.overview,
    rating: col.rating,
    year: col.parts[0]?.year,
    type: 'movie',
    genre: ['Movies Collection', 'Franchise', `${col.partsCount || col.parts.length} Films`]
  }));
}
