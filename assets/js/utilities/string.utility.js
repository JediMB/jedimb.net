/**
 * Returns an identical string with the first character changed to uppercase
 * @param {string} text 
 * @returns {string}
 */
export function firstCharToLowerCase(text) {
    return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Returns an identical string with the first character changed to uppercase
 * @param {string} text 
 * @returns {string}
 */
export function firstCharToUpperCase(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * @param {string} text 
 * @param {'pascal' | 'snake' | 'kebab'} oldCase 
 * @returns {string}
 */
export function toCamelCase(text, oldCase) {
    switch (oldCase) {
        case 'kebab':
            return text.toLowerCase().replaceAll(/\-([a-z])/g, (_, char) => char.toUpperCase());

        case 'pascal':
            return firstCharToLowerCase(text);

        case 'snake':
            return text.toLowerCase().replaceAll(/\_([a-z])/g, (_, char) => char.toUpperCase());

        default:
            throw new Error('Invalid old case type argument');
    }
}