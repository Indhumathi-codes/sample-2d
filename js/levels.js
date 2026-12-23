/* Handcrafted, BFS-verified puzzle levels for Rotating Rooms.
 * Each room has a 5x5 interior grid and doorway edges (N, E, S, W) at center index 2.
 * Legend:
 *   .  Empty       #  Stone wall
 *   P  Player      E  Exit arch
 *   K  Sun Key     C  Brass Crate
 *   a  Amber Plate A  Amber Gate
 *   t  Teal Plate  T  Teal Gate
 */
(function (root, factory) {
  const levels = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = levels;
  }
  if (typeof window !== 'undefined') {
    window.RRLevels = levels;
  }
})(this, function () {
  'use strict';

  return [
  {
    "name": "First Turn",
    "par": 6,
    "hint": "Click the right chamber's left arrow (\u21b6) to swing its wall into a bridge.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "..P..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "N",
          "grid": [
            ".#...",
            ".#...",
            ".#E..",
            ".#...",
            ".#..."
          ]
        }
      ]
    ]
  },
  {
    "name": "Heavy Drop",
    "par": 3,
    "hint": "Press Q or E to turn your chamber and drop through the open floor.",
    "rooms": [
      [
        {
          "doors": "E",
          "grid": [
            ".....",
            ".....",
            ".....",
            ".....",
            ".P..."
          ]
        }
      ],
      [
        {
          "doors": "N",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "..E..",
            "#####",
            "....."
          ]
        }
      ]
    ]
  },
  {
    "name": "Sun Key",
    "par": 6,
    "hint": "Turn your chamber to collect the Sun Key and align the bridge to the Exit.",
    "rooms": [
      [
        {
          "doors": "N",
          "grid": [
            "...#.",
            "...#.",
            "K.P#.",
            "...#.",
            "...#."
          ]
        },
        {
          "doors": "W",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "..E..",
            "#####",
            "....."
          ]
        }
      ]
    ]
  },
  {
    "name": "The Vault",
    "par": 12,
    "hint": "Cross the upper bridge, drop down to the key, then turn toward the Exit.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".P...",
            "#####",
            "....."
          ]
        },
        {
          "doors": "WS",
          "grid": [
            ".....",
            ".....",
            ".....",
            "##.##",
            "....."
          ]
        }
      ],
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".E...",
            "#####",
            "....."
          ]
        },
        {
          "doors": "N",
          "grid": [
            ".#...",
            ".#...",
            ".#K..",
            ".#...",
            ".#..."
          ]
        }
      ]
    ]
  },
  {
    "name": "Counterweight",
    "par": 7,
    "hint": "Push the crate left onto the amber plate to raise the brass gate.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "aCP..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "N",
          "grid": [
            ".#...",
            ".#...",
            ".#A..",
            ".#...",
            ".#E.."
          ]
        }
      ]
    ]
  },
  {
    "name": "Clockwork Drop",
    "par": 16,
    "hint": "Push the crate down the shaft onto the amber plate, then follow it to the Exit.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "P.C..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "WS",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".....",
            "##.##",
            "....."
          ]
        }
      ],
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".EA..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "N",
          "grid": [
            ".#...",
            ".#...",
            ".#a..",
            ".#...",
            ".#..."
          ]
        }
      ]
    ]
  },
  {
    "name": "Two-Key Spire",
    "par": 13,
    "hint": "Gather both Sun Keys across the turning chambers to unseal the Exit Arch.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".P...",
            "#####",
            "....."
          ]
        },
        {
          "doors": "WS",
          "grid": [
            ".....",
            ".....",
            ".K...",
            "##.##",
            "....."
          ]
        }
      ],
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".E...",
            "#####",
            "....."
          ]
        },
        {
          "doors": "N",
          "grid": [
            ".#...",
            ".#...",
            ".#K..",
            ".#...",
            ".#..."
          ]
        }
      ]
    ]
  },
  {
    "name": "Crosswind Hall",
    "par": 24,
    "hint": "Weight the amber plate, drop down the bolted shaft, grab the Key, then turn to the Exit.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "aCP..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "WS",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".....",
            "##.##",
            "....."
          ]
        },
        null
      ],
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".E...",
            "#####",
            "....."
          ]
        },
        {
          "doors": "NEW",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".A...",
            "#####",
            "....."
          ]
        },
        {
          "doors": "N",
          "grid": [
            ".#...",
            ".#...",
            ".#K..",
            ".#...",
            ".#..."
          ]
        }
      ]
    ]
  },
  {
    "name": "Twin Locks",
    "par": 16,
    "hint": "Park a crate on each plate \u2014 amber and teal \u2014 to unseal both gates.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "aCP..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "WS",
          "grid": [
            ".....",
            ".....",
            "..C..",
            "##.##",
            "....."
          ]
        }
      ],
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".E.A.",
            "#####",
            "....."
          ]
        },
        {
          "doors": "NW",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "T...t",
            "#####",
            "....."
          ]
        }
      ]
    ]
  },
  {
    "name": "Grand Horology",
    "par": 27,
    "hint": "Balance both crates on their matching plates, collect both keys, and reach the Grand Arch.",
    "rooms": [
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "aCP..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "EWS",
          "grid": [
            ".....",
            ".....",
            ".K.C.",
            "##.##",
            "....."
          ]
        },
        {
          "doors": "N",
          "grid": [
            ".#...",
            ".#...",
            ".#K..",
            ".#...",
            ".#..."
          ]
        }
      ],
      [
        {
          "doors": "E",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".EA..",
            "#####",
            "....."
          ]
        },
        {
          "doors": "NW",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            "T...t",
            "#####",
            "....."
          ]
        },
        {
          "doors": "W",
          "locked": true,
          "grid": [
            ".....",
            ".....",
            ".....",
            "#####",
            "....."
          ]
        }
      ]
    ]
  }
];
});
