# Read aloud actions

The native card reader (the captain's "great, lets get this built") adds a window setting, Read cards aloud, with a speed, and the captain's recorded choice on the review was to let the first mate turn the switch on or off and set the speed.
The first mate is told, in each action's own description in the catalog `app_state` serves, about two new actions: `read-aloud` (on or off) and `read-speed` (0.75 to 2, where 1 is normal).
Each rule's one home is its action's description: a computer with no voice of its own cannot read aloud, and the voice is chosen only in the reading pill and Settings, never by the first mate.
`read-aloud` and `read-speed` join the names the `app_change` description takes; both are window settings, so they keep to the window the captain means.
The fixed context grows by those two names and the two descriptions, about 150 tokens; the catalog itself is read through `app_state`.
