# Tournaments the owner sends in

The public can't post tournaments; they email them to billiardactiontime@gmail.com. When the owner passes one on,
add it to a JSON file here (one file per week or per pool hall is fine) and push to `main`. Every server start
loads these (see `src/ownertourneys.js`): they go live, published and verified, on the next deploy.

```json
{ "tournaments": [
  { "name": "Friday Night 9-Ball", "date": "2027-01-08", "time": "19:00", "game": "9-Ball",
    "entry": "$20", "added": "$100", "race": "Race to 5", "format": "Double elimination", "repeatWeeks": 3,
    "notes": "Sign-ups at 6:30.", "director": { "name": "Room manager", "phone": "555-123-4567" },
    "venue": { "name": "Rack Room", "address": "1 Main St", "city": "Detroit", "state": "MI", "zip": "48201" } }
] }
```
- `game`: one of 9-Ball, 8-Ball, 10-Ball, One Pocket, Banks, Straight Pool, Scotch Doubles; anything else shows as Other.
- `repeatWeeks`: extra weekly dates after the first (0-11).
- Never put an address or phone that isn't on the flyer or the owner's message.
