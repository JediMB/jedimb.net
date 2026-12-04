export default class SVG {
    /**
     * 
     * @param {string} symbolId 
     * @param {string} [width='2em'] 
     * @param {string} [height='2em'] 
     * @returns {SVGSVGElement|null}
     */
    static fromSymbol(symbolId, width = '2em', height = '2em') {
        /** @type {SVGSymbolElement} */
        const symbol = document.querySelector(
            symbolId[0] === '#' ? symbolId : `#${symbolId}`
        );

        if (!(symbol instanceof SVGSymbolElement))
            return null;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

        for (const {localName, value} of symbol.attributes)
            localName !== 'id' && svg.setAttribute(localName, value);

        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        width && svg.setAttribute('width', width);
        height && svg.setAttribute('height', height);

        svg.innerHTML = symbol.innerHTML;

        return svg;
    }
}