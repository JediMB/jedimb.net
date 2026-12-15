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

    /**
     * @param {object} param0 
     * @param {{title: string, symbolId: string}} param0.defaultState 
     * @param {{title: string, symbolId: string}} param0.activeState 
     * @param {(event: PointerEvent) => void} param0.onClick
     * @param {HTMLElement} [param0.appendTo] 
     * @param {boolean} [param0.disabled] 
     * @returns {HTMLButtonElement}
     */
    static createButton({ defaultState, activeState, onClick, appendTo, disabled }) {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = defaultState.title;
        button.ariaLabel = defaultState.title;
        button.addEventListener('click', onClick);

        const defaultSvg = SVG.fromSymbol(defaultState.symbolId);
        const svgs = [ defaultSvg ];

        if (activeState?.title && activeState?.symbolId) {
            const activeSvg = SVG.fromSymbol(activeState.symbolId);

            if (activeSvg) {
                svgs.push(activeSvg);
                defaultSvg.classList.add('inactive-content');
                activeSvg.classList.add('active-content');
            }

            button.dataset.titleActive = activeState.title
            button.dataset.titleInactive = defaultState.title;
        }

        button.disabled = !!disabled;
        button.append(...svgs);
        appendTo?.append(button);
        return button;
    }
}