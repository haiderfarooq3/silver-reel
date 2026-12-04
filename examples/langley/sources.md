# Langley Aerodrome Short (silver-reel demo): claim-by-claim sources

Researched 2026-12-04. Every claim in voice/script.json has at least two independent sources.

## Source list (with link check, 2026-12-04)
| key | source | URL | check |
|-|-|-|-|
| NASM-A | Smithsonian National Air and Space Museum, "Langley Aerodrome A" (object A19180001000) | https://airandspace.si.edu/collection-objects/langley-aerodrome-a/nasm_A19180001000 | 200 |
| NASM-W | Smithsonian National Air and Space Museum, "1903 Wright Flyer" (object A19610048000) | https://airandspace.si.edu/collection-objects/1903-wright-flyer/nasm_A19610048000 | 200 |
| SMAG | Smithsonian Magazine, David Kindy, "This Odd Early Flying Machine Made History but Didn't Have the Right Stuff", May 5, 2021 (quotes NASM senior curator Peter Jakab) | https://www.smithsonianmag.com/smithsonian-institution/odd-early-flying-machine-made-history-didnt-have-right-stuff-180977658/ | 403 to scripts (Cloudflare); loads fine in the browser (title checked in a real tab) |
| SIL | Smithsonian Libraries, "Samuel P. Langley: Aviation Pioneer" | https://sil.si.edu/ondisplay/langley/intro.htm | 200 |
| NPS-FF | National Park Service, "The First Flight" | https://www.nps.gov/articles/firstflight.htm | 200 |
| NPS-WF | National Park Service, "The Wright Flyer" | https://www.nps.gov/articles/wrightflyer.htm | 200 |
| NPS-L | National Park Service, "First Flight Landing" (Kill Devil Hills marker) | https://www.nps.gov/places/000/first-flight-landing.htm | 200 |
| NPS-D | National Park Service, Dayton Aviation Heritage NHP, "Wilbur and Orville" | https://www.nps.gov/daav/learn/kidsyouth/wilburandorville.htm | 200 |
| NOVA | PBS NOVA, "The Unlikely Inventors", interview with Tom Crouch (NASM senior curator of aeronautics), 2003 | https://www.pbs.org/wgbh/nova/article/unlikely-inventors | 200 |
| SCIAM | Scientific American blog, "Why Did the Wright Brothers Succeed When Others Failed?", 2020 | https://www.scientificamerican.com/blog/observations/why-did-the-wright-brothers-succeed-when-others-failed | 200 |
| NYT | The New York Times, "Flying Machines Which Do Not Fly.", Oct. 9, 1903, page 6 (archive page) | https://www.nytimes.com/1903/10/09/archives/flying-machines-which-do-not-fly.html | 403 to scripts; loads fine in the browser (title + date "Oct. 9, 1903 ... Page 6" checked in a real tab; full text behind TimesMachine) |
| SNOPES | Snopes fact check (read the TimesMachine scan; quotes the editorial) | https://www.snopes.com/fact-check/wright-brothers-flight-nyt/ | 200 |
| WP-LA | Wikipedia, "Langley Aerodrome" | https://en.wikipedia.org/wiki/Langley_Aerodrome | 429 to PowerShell (rate limit), 200 in the browser |
| WP-SL | Wikipedia, "Samuel Langley" | https://en.wikipedia.org/wiki/Samuel_Langley | same |
| WP-CM | Wikipedia, "Charles M. Manly" | https://en.wikipedia.org/wiki/Charles_M._Manly | same |
| WP-NYT | Wikipedia, "Flying Machines Which Do Not Fly" | https://en.wikipedia.org/wiki/Flying_Machines_Which_Do_Not_Fly | same |
| MEMOIR | Langley & Manly, "Langley Memoir on Mechanical Flight" (Smithsonian, 1911): houseboat and launch details, for shots only | https://www.gutenberg.org/files/47981/47981-h/47981-h.htm (503 "down for maintenance" at check time) or the PDF https://www.wright-brothers.org/History_Wing/History_of_the_Airplane/Doers_and_Dreamers/Wright_Smithsonian_Controversy/Langley-Memoir-on-Mechanical-Flight.pdf (200) | see left |
| SI-REC | Smithsonian collections record for Aerodrome A (exact dimensions) | https://collections.si.edu/search/detail/edanmdm:nasm_A19180001000 | bot-verification page even in the browser; numbers taken from the search snippet; NOT in the description |

## Claims in the script
1. hook "Nine days before the Wright brothers flew, the Army's flying machine fell into a river."
   - Dec 8, 1903 crash into the Potomac: NASM-A ("a second attempt was made on December 8, 1903 ... smashed into the water"), WP-LA ("On the second attempt, December 8, the craft collapsed after launch and again fell into the river").
   - Wrights flew Dec 17, 1903: NASM-W, NPS-FF. 17 - 8 = 9 days. WP-LA says it directly: "Nine days after the December 8, 1903, failure, the Wright brothers conducted four successful flights near Kitty Hawk". SMAG: "Less than 10 days later, the Wright brothers would fly into history".
   - "the Army's flying machine": the War Department paid for it "to build one of his aerodromes for the military" (NPS-D); "The U.S. Department of War took an interest and provided $50,000 in grants to fund the project" (SMAG); "The remains of the Aerodrome A were left with the Smithsonian Institution by the War Department" (NASM-A); WP-LA: "The U.S. Army paid $50,000 for the project". The War Department's Board of Ordnance and Fortification (an Army board) made the grant (WP-LA, NASM-A names the Board when it refused more money).
2. grant "Samuel Langley, head of the Smithsonian, built it with a $50,000 grant."
   - Langley = third Secretary (head) of the Smithsonian: SMAG ("The third Secretary of the Smithsonian Institution, Samuel Pierpont Langley"; served 1887-1906), NOVA ("Samuel Langley ... the third Secretary of the Smithsonian"), NPS-D ("the third Secretary of the Smithsonian"), WP-SL.
   - $50,000: SMAG ("$50,000 in grants"), NPS-D ("$50,000"), WP-LA ("made $50,000 in grants to the Smithsonian for construction of a full-scale man-carrying version"), NOVA (Langley "spent about $50,000").
   - Year of the grant: 1898 (WP-LA, WP-SL) vs 1899 (NPS-D). Script gives no year.
3. boat "It launched by catapult from a houseboat on the Potomac."
   - NASM-A ("assembled on the rear of a catapult track mounted on a large house-boat moored near Widewater, Va."; Dec 8 "the houseboat launching platform was located on the Potomac River in Washington, D.C."), WP-LA ("Langley again used a houseboat catapult for launch"), SMAG ("loaded on the houseboat on the Potomac River").
4. first "On the first try, in October 1903, it plunged into the river."
   - Oct 7, 1903: NASM-A ("Immediately after launching, the Aerodrome plunged into the river at a forty-five-degree angle"), WP-LA ("On the first flight attempt, October 7, 1903, the craft failed to fly and dropped into the Potomac River immediately after launch"), SMAG.
5. mortar "A reporter said it went in like a handful of mortar."
   - NASM-A ("A Washington reporter on the scene remarked that it entered the water 'like a handful of mortar.'"), WP-SL ("a plunge into the river 'like a handful of mortar,' according to one reporter"). Neither names the reporter, so the script says "a reporter". Belongs to the October 7 try (both sources).
6. paper "The New York Times guessed real flight was 1 to 10 million years away."
   - Editorial "Flying Machines Which Do Not Fly.", NYT, Friday Oct. 9, 1903, page 6 (NYT archive page; SNOPES read the TimesMachine scan; WP-NYT). Wording: "it might be assumed that the flying machine which will really fly might be evolved by the combined and continuous efforts of mathematicians and mechanicians in from one million to ten million years" (SNOPES quote; same text on the NYT archive search result and WP-NYT).
   - Written two days after the Oct 7 failure (SNOPES, WP-NYT). Watch out: a viral 2023 post dated it Dec 8, 1903, "9 days" before the Wrights; that is wrong (SNOPES). The script keeps it after the October try.
   - "guessed": the editorial frames it as "it might be assumed", so "guessed" is fair.
7. second "On December 8, it broke apart and trapped its pilot in icy water."
   - Broke apart at launch: NASM-A ("Just after takeoff, the Aerodrome A reared up, collapsed upon itself, and smashed into the water"), WP-SL ("the craft broke up as it left the catapult"), WP-LA ("collapsed after launch").
   - Pilot trapped in freezing water: NASM-A ("momentarily trapping Manly underneath the wreckage in the freezing Potomac before he was rescued, unhurt"), WP-CM ("he was briefly trapped underwater after the second test"). SIL: "a cold early December 1903 day ... the cold river". "icy" = NASM's "freezing".
8. rescue "Charles Manly was rescued unhurt. Langley was mocked and never tried again."
   - Pilot Charles M. Manly, rescued unhurt: NASM-A, WP-CM ("Manly was rescued unhurt"), WP-LA ("Rescuers pulled Manly unhurt from the water each time").
   - Mocked: NASM-A ("he suffered much public ridicule"), SMAG ("Langley was humiliated by the press"; Jakab: "he took a lot of ridicule"), WP-LA ("object of scorn in newspapers and the U.S. Congress"), and the NYT editorial itself.
   - Never tried again: NASM-A ("This second crash ... ended the aeronautical work of Samuel Langley. His request to the Board of Ordnance and Fortification for further funding was refused"), WP-LA ("He made no further tests"), SIL ("Langley would not try to fly again"), SMAG ("ended Langley's aeronautical work").
9. nine "Nine days later, two bicycle makers flew in North Carolina."
   - Dec 17, 1903 at Kitty Hawk, North Carolina: NASM-W, NPS-FF, NPS-WF. The spot is Kill Devil Hills, near Kitty Hawk (NPS-L).
   - Bicycle makers: NPS-D (Wright Cycle Company 1892-1908; Wright-made bicycles sold 1896-1900), NOVA ("two bicycle makers from Dayton, Ohio").
10. flyer "Their plane cost under $1,000. It flew for 12 seconds."
   - Under $1,000: NOVA (Crouch: "from 1899 to the end of the 1903 flying season, they probably spent less than $1,000"), SCIAM ("The Wright Flyer cost the brothers less than $1,000 ... to construct"). Also NPS-D (Orville later recalled that inventing the airplane cost "about $1,000") and Wikipedia "Wright brothers" ("The Flyer cost less than a thousand dollars"). The whole 1899-1903 program was about or under $1,000, so the plane alone was under $1,000.
   - 12 seconds (and 120 feet, Orville at the controls, 10:35 a.m.): NASM-W ("a 12-second flight, traveling 36 m (120 ft), with Orville piloting"), NPS-FF ("The flight lasted only 12 seconds"), NPS-WF ("flew for 12 seconds at an altitude of 8 feet, landing 120 feet away"), NOVA ("120 feet, 12 seconds").
11. payoff "The Times had guessed millions of years. It took 69 days."
   - "millions of years" sums up "from one million to ten million years" (claim 6).
   - Oct 9 -> Dec 17, 1903 = 22 (rest of October) + 30 (November) + 17 = 69 days. SNOPES ("The Wright brothers took flight on Dec. 17, 1903, 69 days later"), WP-NYT ("Sixty-nine days after the article's publication").

## Cut or kept out (and why)
- Total cost "about $70,000": SIL says "almost $70,000", SCIAM "$70,000", WP-SL "$50,000 + $20,000 from the Smithsonian", but other write-ups say the grant was "matched by the Institution" (= $100,000) and NOVA says Langley spent "about $50,000". The breakdown disagrees, so only the $50,000 grant (all sources agree) is used.
- The grant year (1898 vs 1899 in NPS-D): left out.
- "Congress mocked him": only WP-LA/WP-SL say Congress; the famous line "the only thing he ever made fly was Government money" has only one secondary source (FEE quoting Tobin's book). Cut; the script just says he was mocked (press ridicule is in NASM-A, SMAG and the NYT editorial itself).
- Langley's death in 1906 (NASM-A, SMAG, WP-SL agree): true but cut for length.
- NPS-D says the December test fell "into the Potomac River near Quantico, Virginia": wrong place (the Dec 8 launch was in Washington, D.C., at the Anacostia junction per NASM-A and the MEMOIR; Oct 7 was near Widewater, Va.). Not used; the script only says "the Potomac".
- Epilogue (verified, not used, fits a later Short): 1914 Glenn Curtiss modified and briefly flew the Aerodrome from Keuka Lake for the Smithsonian; the Smithsonian then labeled it the first machine "capable of flight", which started Orville Wright's feud with the Smithsonian; the Flyer went to London's Science Museum in 1928; the Smithsonian corrected its claim in 1942 and the Flyer came home, on display from Dec 17, 1948 (NASM-A, NPS-D, WP-LA, WP-SL).
- "Kill Devil Hills" and "Dayton, Ohio": true (NPS-L, NOVA, NPS-D) but cut for length; the script says "North Carolina".
