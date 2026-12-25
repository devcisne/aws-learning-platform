// Fisher-Yates in its inside-out form: every ordering is equally likely, which sorting by a random key is not. `random`
// returns a number from 0 up to, but not including, 1, like Math.random; it is a parameter so tests can seed it.
// Each item takes a random slot among those filled so far, and the item it displaces moves to the end. When the slot
// is the end itself nothing is displaced. Working with `splice` keeps every value typed as `Item`, even when `Item`
// includes `undefined`, without indexing the array.
export const shuffle = <Item>(items: readonly Item[], random: () => number): Item[] => {
    const shuffled: Item[] = [];
    for (const [index, item] of items.entries()) {
        const slot = Math.floor(random() * (index + 1));
        shuffled.push(...shuffled.splice(slot, 1, item));
    }
    return shuffled;
};
