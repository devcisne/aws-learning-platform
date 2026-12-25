// The letter an option is listed under: A for the first, B for the second. Apart from the question card because the
// summary, which the server renders, uses it too.
export const optionLetter = (index: number): string => String.fromCharCode('A'.charCodeAt(0) + index);
