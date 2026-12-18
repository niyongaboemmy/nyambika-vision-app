# Shopper redesign: plan

December 2026. For the people building and reviewing Nyambika. It covers sign-up, MyTwin, browsing, trying on, the
looks library, sizes and shops.

## The journey

**See clothes on real people → try one on yourself → keep, share or buy it in the right size.**

| Today | After |
|---|---|
| Home is a colour wheel; a phone shows no clothes | Home opens on a person changing outfits, then clothes |
| No page with all clothes; only maker by maker | **Shop**: every piece, search by words or picture |
| Shops open on a purple 3D room; makers are initials | Photographs of their pieces, worn |
| Looks are split between Tried on, Saved and Wardrobe | **Looks**: one library with filters |
| Sizes are a form of numbers | A person who changes with you, or a shirt that already fits |
| Phones have no navigation bar | Home, Shop, Try on, Looks, Me |

## Rules for every screen

1. One main action. Pictures before words. Detail opens in a short sheet.
2. Buttons, chips and search fields are fully round. Cards 22 px, pictures 28 px. One soft shadow, only on what floats.
3. Motion explains a change (a garment flies to you, a look is unveiled). It stops for people who ask for less motion.
4. Every person shown is photographic: the shopper's own photo, or a fictional adult labelled as AI. No cartoons.
5. A shopper's own face and body are never reshaped. Only virtual people follow the sliders.
6. Works from 360 px phones to wide desktops, light and dark, in English, French and Kinyarwanda.

## Phases

| # | Phase | Done when |
|---|---|---|
| 1 | **Real people.** Studio twin from a photo; virtual twin from eight fictional adults in four builds | A twin can be made both ways and dressed |
| 2 | **Foundations.** Round controls, phone navigation bar, sign-in with one field, welcome to MyTwin | A new customer reaches their twin without reading instructions |
| 3 | **Browsing.** New home, Shop, makers directory, shop page, photographic showroom | Any piece is at most two taps from home |
| 4 | **Sizes.** Size from a shirt that fits; how each size sits; used when ordering | Size is chosen for the shopper, and they can see why |
| 5 | **Looks library.** Keep, filter, remove, download with the Nyambika mark, public link on and off | A look can be shared and taken back |
| 6 | **Control.** Makers set trying on per garment; super admin sets the price, free by default | Rules are enforced by the server, not only hidden buttons |
| 7 | **Test.** Full journey on phone, tablet and desktop; light and dark; keyboard | Report with what passed and what did not |

## Who controls trying on

| Who | Setting | Choices |
|---|---|---|
| Maker, per garment | Trying on | **Public**: try and share · **Private**: try, no public link · **Off** |
| Shopper, per look | Public link | Off by default. Turning it off stops the link at once |
| Super admin | Service | On or off, free looks per day, price after those (default 0: free) |

A maker switching a garment to Private or Off also stops public links already made for it.

## Where the ideas come from

- [Google's try-on](https://techcrunch.com/2025/12/11/googles-ai-try-on-feature-for-clothes-now-works-with-just-a-selfie/): several studio pictures of you, choose one, then shop.
- [Baymard, size finders](https://baymard.com/ecommerce-design-examples/size-finder): give a size recommendation beside the size chart.
- [Baymard, mobile shopping apps](https://baymard.com/blog/mobile-app-ux-trends): a labelled "Shop" item in the bottom bar.

## Known limits

- Pictures take about 95 seconds each on the current Mac. A graphics server is needed before launch.
- Skirts can come out at the wrong length or colour, and dresses may keep trousers underneath.
- A new twin starts a new set of looks, because looks are made on the twin.
