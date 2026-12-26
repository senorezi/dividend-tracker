/**
 * A request the use case can't carry out as asked, such as a 51st holding. Its message
 * is written for the person using the page; the API answers 400 with it.
 */
export class InvalidInputError extends Error {}
