export default class ContentTextFormatter {
    /** @type {HTMLElement} */ #container;
    /** @type {HTMLElement} */ #subContainer = null;

    /** @param {HTMLElement} shadowRootElement HTMLElement in the root of a shadow DOM */
    constructor(shadowRootElement) {
        if (!(shadowRootElement.getRootNode() instanceof ShadowRoot)) {
            console.error('Invalid shadowRootElement argument: has a parentElement');
            return;
        }

        this.#container = shadowRootElement;
    }

    /**
     *  @param {string} tag The tag of the HTMLElement type to check for 
     *  @returns {boolean} Whether or not the tag is applied to the current selection
     */
    checkTag(tag) {
        const localName = tag.toLowerCase();
        const selection = getSelection();

        if (selection.isCollapsed)
            return !!this.#findMatchingParent(selection.anchorNode, localName);
        else
            return this.#checkRanges(localName, this.getRanges(selection));
    }

    /**
     * 
     * @param {Selection} selection 
     * @param {Object.<string, string>} attributes 
     * @param {HTMLElement[]}
     */
    applyContentLinks(selection, attributes = {}) {
        const ranges = this.getRanges(selection).reverse();

        const contentLinks = [];

        for (const range of ranges) {
            const element = this.#envelopWithElement(range, 'content-link');
            
            for (const attribute in attributes)
                element.setAttribute(attribute, attributes[attribute]);

            contentLinks.push(element);
        }

        return contentLinks;
    }

    /**
     * @param {Selection} selection  
     * @returns {Range[]}
     */
    getRanges(selection) {
        const ranges = [];
        
        for (let i = 0; i < selection.rangeCount; i++)
            ranges.push(selection.getRangeAt(i));

        return ranges;
    }

    /**
     * @param {Selection} selection 
     * @return {boolean}
     */
    isInsideAWord({ anchorNode, anchorOffset }) {
        const textContent = anchorNode.textContent;

        return anchorNode.nodeType === Node.TEXT_NODE
            && anchorOffset !== 0
            && anchorOffset !== textContent.length
            && textContent[anchorOffset] !== ' '
            && textContent[anchorOffset-1] !== ' ';
    }

    /**
     * @param {Selection} selection  
     * @param {number} originalOffset
     */
    selectWord(selection) {
        if (!selection.isCollapsed)
            return console.error('Trying to select a word with a non-collapsed selection');

        selection.modify('extend', 'backward', 'word');
        const offset = selection.toString().length;
        selection.collapseToStart();
        selection.modify('extend', 'forward', 'word');
        return offset;
    }

    /** @param {HTMLElement} subContainer  */
    setSubContainer(subContainer) {
        this.#subContainer = subContainer;
    }

    /** @param {string} tag The tag of the HTMLElement type that is to be removed or applied */
    toggleTag(tag) {
        const localName = tag.toLowerCase();
        const selection = getSelection();
        
        if (selection.isCollapsed)
            this.#toggleAtPosition(selection, localName);
        else
            this.#toggleAllRanges(selection, localName);
    }
    
    /**
     * @param {string} localName 
     * @param {Range[]} ranges 
     * @returns {boolean} Whether all ranges are entirely enclosed with the provided tag type
     */
    #checkRanges(localName, ranges) {
        for (const range of ranges) {
            const commonAncestor = range.commonAncestorContainer;

            if (commonAncestor.nodeType === Node.TEXT_NODE) {
                if (this.#findMatchingParent(commonAncestor.parentElement, localName))
                    continue;

                return false;
            }

            if (this.#findMatchingParent(commonAncestor, localName))
                continue;

            if (this.#findTextNodeBy(range.cloneContents(),
                textNode => textNode.textContent.trim() && !this.#findMatchingParent(textNode.parentElement, localName))
            )
                return false;
        }

        return true;
    }

    /**
     * @param {Range} range 
     * @param {string} localName 
     * @param {HTMLElement}
     */
    #envelopWithElement(range, localName) {
        const container = this.#subContainer || this.#container;

        const afterRange = document.createRange();
        afterRange.setStart(range.endContainer, range.endOffset);
        afterRange.setEnd(container, container.childNodes.length);
        const afterContents = afterRange.extractContents();

        range.setEnd(container, container.childNodes.length);
        const contents = range.extractContents();
        const newElement = document.createElement(localName);
        newElement.append(contents);

        container.append(newElement);
        container.append(afterContents);
        return newElement;
    }

    /**
     * @param {Range} range 
     * @param {string} localName 
     * @param {Node} endNode 
     * @param {number} endOffset 
     */
    #escapeTag(range, localName, endNode, endOffset) {
        const container = this.#subContainer || this.#container;

        const afterRange = document.createRange();
        afterRange.setStart(endNode, endOffset);
        afterRange.setEnd(container, container.childNodes.length);
        const afterContents = afterRange.extractContents();

        range.setEnd(container, container.childNodes.length);
        this.#reformatRange(range, localName, 'remove');

        container.append(afterContents);
    }

    /**
     * @param {HTMLElement} element 
     * @param {string} localName 
     * @returns {HTMLElement|null}
     */
    #findMatchingParent(element, localName) {
        while (element && element.localName !== localName) {
            element = element.parentElement;
        }

        return element;
    }

    /**
     * @param {HTMLElement} parentElement 
     * @param {number} [offset=0] Character offset determining which text node is correct
     * @returns {[Text|null, number]}
     */
    #findTextChild(parentElement, offset = 0) {
        for (const child of parentElement.childNodes) {
            if (child.nodeType === Node.TEXT_NODE) {
                if (offset <= child.textContent.length)
                    return [ child, offset ];

                offset -= child.textContent.length;
            }

            const [ descendant, newOffset ] = this.#findTextChild(child, offset);

            if (descendant)
                return [ descendant, newOffset ];

            offset = newOffset;
        }

        return [ null, offset ];
    }

    /**
     * @param {HTMLElement|DocumentFragment} parentElement 
     * @param {(textNode: Text) => boolean} conditionCallback 
     * @returns {Text|null}
     */
    #findTextNodeBy(parentElement, conditionCallback) {
        for (const child of parentElement.childNodes) {
            if (child.nodeType === Node.TEXT_NODE && conditionCallback(child))
                return child;

            const descendant = this.#findTextNodeBy(child, conditionCallback);

            if (descendant)
                return descendant;
        }

        return null;
    }

    /**
     * @param {Selection} selection 
     * @param {string} localName 
     */
    #formatWord(selection, localName) {
        const selectionOffset = this.selectWord(selection);
        const range = selection.getRangeAt(0);
        const newElement = this.#reformatRange(range, localName, 'replace');

        const [ foundNode, foundOffset ] = this.#findTextChild(newElement, selectionOffset);

        selection.setPosition(foundNode, foundOffset);
    }

    /**
     * @param {Range} range 
     * @param {string} localName 
     * @param {'replace'|'remove'} formattingMode 
     * @returns {HTMLElement|null} Returns the new HTMLElement if formattingMode is 'replace'
     */
    #reformatRange(range, localName, formattingMode) {
        const contents = range.extractContents();
        contents.querySelectorAll(localName)
            .forEach(match => match.replaceWith(...match.childNodes));
        contents.normalize();

        if (formattingMode === 'remove') {
            range.insertNode(contents);
            return null;
        }

        const newElement = document.createElement(localName);
        newElement.append(contents);
        range.insertNode(newElement);

        return newElement;
    }

    /**
     * @param {Selection} selection 
     * @param {string} localName 
     */
    #toggleAtPosition(selection, localName) {
        const { anchorNode, anchorOffset } = selection;
        const parentMatch = this.#findMatchingParent(anchorNode, localName);
        const isInsideAWord = this.isInsideAWord(selection);

        if (parentMatch) {
            if (isInsideAWord) {
                this.#unformatWord(selection, localName);
                return;
            }

            const range = selection.getRangeAt(0);
            this.#escapeTag(range, localName, anchorNode, anchorOffset);
            return;
        }

        if (isInsideAWord) {
            this.#formatWord(selection, localName);
            return;
        }

        const element = document.createElement(localName);
        const range = selection.getRangeAt(0);
        range.insertNode(element);
        selection.setPosition(element, 0);
    }

    /**
     * @param {Selection} selection 
     * @param {string} localName 
     */
    #toggleAllRanges(selection, localName) {
        const ranges = this.getRanges(selection).reverse();

        if (!this.#checkRanges(localName, ranges)) {
            for (const range of ranges)
                this.#reformatRange(range, localName, 'replace');
            return;
        }

        for (const range of ranges) {
            const ancestor = (range.commonAncestorContainer instanceof HTMLElement)
                ? range.commonAncestorContainer
                : range.commonAncestorContainer.parentElement;

            if (ancestor.querySelector(localName))
                this.#reformatRange(range, localName, 'remove');
            
            if (this.#findMatchingParent(ancestor, localName))
                this.#escapeTag(range, localName, range.endContainer, range.endOffset);
        }
    }

    /**
     * @param {Selection} selection 
     * @param {string} localName 
     */
    #unformatWord(selection, localName) {
        const originalOffset = this.selectWord(selection);
        const range = selection.getRangeAt(0)
        this.#escapeTag(range, localName, selection.focusNode, selection.focusOffset);
        selection.collapseToStart();
        for (let i = 0; i < originalOffset; i++)
            selection.modify('move', 'forward', 'character');
    }
}