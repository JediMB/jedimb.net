/* Framework */


/* IMPORT: /js/framework/custom-elements/content-editable.js */



/* IMPORT: /js/utilities/content-clipboard-manager.js */

class ContentClipboardManager {
    /** @type {HTMLElement} */ #container;
    /** @type {HTMLElement} */ #subContainer = null;
    /** @type {Object.<string, { name: string, attributes: string[] }>} */ #validInlineTags = {};

    /**
     * @param {HTMLElement} container 
     * @param {Object.<string, { name: string, attributes: string[] }>} validInlineTags 
     */
    constructor(container, validInlineTags) {
        this.#pasteEvent = this.#pasteEvent.bind(this);

        this.#container = container;

        if (validInlineTags)
            this.#validInlineTags = validInlineTags;

        this.#container.addEventListener('paste', this.#pasteEvent);
    }

    async copy() { await this.#copyToClipboard(); }

    async cut() { await this.#copyToClipboard({deleteSelection: true}); }

    async paste() {
        const [data, contentType] = await this.#findClipboardText('text/html', 'text/plain');

        if (!data) return;

        this.#pasteToSelection(data, contentType);
    }

    /** @param {HTMLElement} subContainer  */
    setSubContainer(subContainer) {
        this.#subContainer = subContainer;
    }

    /** @param {Object.<string, { name: string, attributes: string[] }>} newInlineTags  */
    setValidInlineTags(newInlineTags) {
        this.#validInlineTags = newInlineTags;
    }

    /**
     * @param {string} html 
     * @returns {string}
     */
    #cleanUp(html) {
        const container = document.createElement('div');
        container.innerHTML = html;

        const elements = container.querySelectorAll('*');

        for (const element of elements) {
            const isValid = this.#validInlineTags.includes(element.localName);

            if (!isValid) {
                element.replaceWith(...element.childNodes);
                continue;
            }

            for (const { localName: attribute } of element.attributes) {
                if (!this.#validInlineTags[element.localName].attributes.includes(attribute))
                    element.removeAttribute(attribute);
            }
        }

        return container.innerHTML;
    }

    /**
     * @param {object} options 
     * @param {boolean} options.deleteSelection
     */
    async #copyToClipboard(options) {
        const selection = getSelection();

        if (selection.isCollapsed)
            return;

        try {
            const validRanges = selection.getComposedRanges()
                .map((_, index) => selection.getRangeAt(index))
                .filter(range => (this.#subContainer || this.#container).contains(range.commonAncestorContainer));

            const selectedContents = validRanges.map(range => {
                let contents = range.cloneContents();
                
                let element = range.commonAncestorContainer;
                if (element.nodeType === Node.TEXT_NODE)
                    element = element.parentElement;

                while (element && element !== (this.#subContainer || this.#container)) {
                    const newElement = document.createElement(element.localName);
                    newElement.append(contents);
                    contents = newElement;
                    element = element.parentElement;
                }

                return contents;
            });

            if (options?.deleteSelection)
                validRanges.forEach(range => range.deleteContents());

            if (!selectedContents.length)
                return;

            const [text, html] = this.#getTextAndHTML(selectedContents);

            const clipboardItem = new ClipboardItem({
                'text/plain': new Blob([text], { type: 'text/plain' }),
                'text/html': new Blob([html], { type: 'text/html' })
            });

            await navigator.clipboard.write([clipboardItem]);
        }
        catch (_) {
            if (options?.deleteSelection) {
                document.execCommand('cut');
                console.error('Fell back to execCommand cut functionality');
                return;
            }

            document.execCommand('copy');
            console.error('Fell back to execCommand copy functionality');
        }
    }

    /**
     * @typedef {'text/html'|'text/plain'} ContentType
     * @param  {...ContentType} wantedContentTypes 
     * @returns {Promise<[string, ContentType]|null[]>}
     */
    async #findClipboardText(...wantedContentTypes) {
        const content = await navigator.clipboard.read();

        for (const type of wantedContentTypes) {
            const item = content.find(i => i.types.includes(type));

            if (item) {
                const blob = await item.getType(type);
                return [await blob.text(), type];
            }
        }
        
        return [null];
    }

    #pasteEvent = (event) => {
        if (!(this.#subContainer || this.#container).isContentEditable)
            return;

        for (const type of ['text/html', 'text/plain']) {
            const data = event.clipboardData.getData(type);

            if (data) {
                event.preventDefault();
                event.stopPropagation();
                this.#pasteToSelection(data, type);
                return;
            }
        }
    }

    /**
     * @param {string} data 
     * @param {ContentType} type 
     */
    #pasteToSelection(data, type) {
        const selection = getSelection();

        try {
            const validRanges = selection.getComposedRanges()
                .map((_, index) => selection.getRangeAt(index))
                .filter(range => (this.#subContainer || this.#container).contains(range.commonAncestorContainer));

            data = this.#cleanUp(data);

            switch (type) {
                case 'text/html':
                    for (const range of validRanges) {
                        range.deleteContents();
                        range.insertNode(range.createContextualFragment(data));
                        range.collapse();
                    }
                    break;

                case 'text/plain':
                    for (const range of validRanges) {
                        range.deleteContents();
                        range.insertNode(document.createTextNode(data));
                        range.collapse();
                    }
                    break;
            }
        }
        catch (_) {
            document.execCommand('paste');
            console.error('Fell back to execCommand paste functionality');
        }
    }

    /**
     * @param  {Node[]} nodes 
     * @returns {[text: string, html: string]}
     */
    #getTextAndHTML(nodes) {
        const container = document.createElement('div');
        container.append(...nodes);
        return [ container.innerText, container.innerHTML ];
    }
}


/* IMPORT: /js/custom-elements/content-editor/content-link-element.js */



/* IMPORT: /js/utilities/content-text-formatter.js */

class ContentTextFormatter {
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


/* IMPORT: /js/utilities/modifier-keys.utility.js */

class ModifierKeys {
    /** @type {0b0} */ static NONE = Object.freeze(0b0);
    /** @type {0b1} */ static SHIFT = Object.freeze(0b1);
    /** @type {0b10} */ static CTRL = Object.freeze(0b10);
    /** @type {0b100} */ static ALT = Object.freeze(0b100);
    /** @type {0b1000} */ static META = Object.freeze(0b1000);

    /**
     * @param {KeyboardEvent} event 
     * @returns {number} 
     */
    static eventKeys(event) {
        return (event.shiftKey * ModifierKeys.SHIFT)
            + (event.ctrlKey * ModifierKeys.CTRL)
            + (event.altKey * ModifierKeys.ALT)
            + (event.metaKey * ModifierKeys.META);
    }

    /**
     * @param {KeyboardEvent|PointerEvent} event 
     * @param {number} modifiers 
     * @returns {boolean}
     */
    static inEvent(event, modifiers) {
        return modifiers === ModifierKeys.eventKeys(event);
    }
}


/* IMPORT: /js/utilities/svg.utility.js */

class SVG {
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


/* IMPORT: /js/components/modal-popup-component.js */

class ModalPopupComponent extends HTMLElement {
    /** @type {HTMLTemplateElement} */ #template;
    /** @type {HTMLButtonElement[]} */ #focusTargets = [];
    /** @type {HTMLElement} */ #currentModal = null;
    /** @type {HTMLFormElement} */ #currentForm = null;

    constructor() {
        super();
        this.#keydownCapture = this.#keydownCapture.bind(this);
    }

    connectedCallback() {
        this.#template = this.querySelector('template');
    }

    disconnectedCallback() {}

    close() {
        this.#currentModal.querySelector('dialog')?.close();
        this.#currentModal.remove();
        this.#currentModal = null;
        this.#currentForm = null;
        this.#focusTargets = [];
        this.onclick = null;
        this.onkeydown = null;
        document.removeEventListener('keydown', this.#keydownCapture);
        document.documentElement.classList.remove('disable-scrolling');
    }

    /**
     * @param {object} param0
     * @param {string|null} param0.title
     * @param {string|null} param0.prompt
     * @param {PopupInput[]} param0.inputs
     * @param {PopupButton[]} param0.buttons
     */
    create({title, prompt, inputs = [], buttons = [{}]}) {
        if (!this.#template) {
            // TODO: Implement proper notification
            console.error('No modal popup template found');
            return;
        }

        /** @type {DocumentFragment} */
        const clone = this.#template.content.cloneNode(true);
        
        this.#currentModal = clone.firstElementChild;

        const dialog = this.#currentModal.querySelector('dialog');

        const heading = dialog.querySelector('h1');
        const body = dialog.querySelector('modal-body');
        const form = body.querySelector('form');
        const buttonList = dialog.querySelector('menu');

        heading.textContent = title?.trim();
        if (!heading.textContent)
            heading.remove();

        const bodyText = prompt?.trim();
        if (bodyText) {
            const div = document.createElement('div');
            div.textContent = bodyText;
            body.append(div);
        }

        if (!inputs?.length)
            form.remove();
        else
            this.#currentForm = form;

        for (const [index, input] of inputs.entries()) {
            if (input.type === 'contenteditable')
                form.append(this.#createContentEditable(input, index));
            else
                form.append(this.#createInputItem(input, index));
        }

        for (const button of buttons)
            buttonList.append(this.#createButtonItem(button));

        this.#focusTargets = [ dialog, ...form.querySelectorAll('input'), ...buttonList.querySelectorAll('button') ];

        document.documentElement.classList.add('disable-scrolling');
        document.addEventListener('keydown', this.#keydownCapture);
        this.append(clone);
        dialog.focus();
    }

    /**
     * @param {PopupButton} param0
     * @returns {HTMLLIElement}
     */
    #createButtonItem({text, type, noValidation, quickCancel, callbackFn}) {
        const listItem = document.createElement('li');
        const button = document.createElement('button');
        listItem.append(button);

        button.type = 'button';

        if (callbackFn && typeof callbackFn !== 'function') {
            button.textContent = '[Error]';
            button.classList.add('btn-warn');
            return listItem;
        }

        button.textContent = text?.trim();
        button.textContent ||= 'Cancel';
        
        switch (type) {
            case 'warn':
                button.classList.add('btn-warn');
                break;

            case 'primary':
                button.classList.add('btn-primary');
                
                if (!this.#currentForm)
                    break;

                this.#currentForm.onkeydown = (event) => {
                    if (event.key === 'Enter' || event.key === 'Return') {
                        button.focus();
                        event.stopPropagation();
                        event.preventDefault();
                    }
                };
                break;

            default:
                button.classList.add('btn-secondary');
                break;
        }

        if (quickCancel) {
            this.onclick = (event) => {
                if (event.target === this.#currentModal) {
                    callbackFn?.call(this);
                    this.close();
                }
            };

            this.onkeydown = (event) => {
                if (event.key === 'Esc') {
                    callbackFn?.call(this);
                    this.close();
                }
            };
        }

        button.addEventListener('click', () => {
            if (!noValidation && this.#currentForm && !this.#currentForm.checkValidity()) {
                return;
            }

            if (this.#currentForm)
                callbackFn?.call(this, new FormData(this.#currentForm));
            else
                callbackFn?.call(this);

            this.close();
        });

        return listItem;
    }

    /**
     * @param {PopupInput} param0 
     * @param {number} index 
     * @returns {HTMLElement}
     */
    #createContentEditable({name, labelText, content, optional}, index) {
        const div = document.createElement('div');

        if (!name || !labelText) {
            console.error('Missing values in createContentEditable argument');
            div.textContent = 'Error';
            return div;
        }

        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.required = !optional;
        input.id = `modal-popup-input-${index}`;
       
        const label = document.createElement('label');
        label.textContent = labelText;
        label.htmlFor = input.id;
        label.append(input);

        /** @type {ContentInputElement} */
        const editable = document.createElement('content-input');
        if (content)
            editable.appendWithin(...content);

        editable.addEventListener('change', () => {
            input.value = editable.contentHTML;
        });

        div.append(label, editable);

        return div;
    }

    /**
     * @param {PopupInput} param0
     * @param {number} index 
     * @returns {HTMLDivElement}
     */
    #createInputItem({type, name, labelText, value, minMax, checked, optional}, index) {
        const div = document.createElement('div');

        if (!type || !name || !labelText) {
            console.error('Missing values in createInputItem argument');
            div.textContent = 'Error';
            return div;
        }

        const label = document.createElement('label');
        const input = document.createElement('input');
        const text = document.createTextNode(labelText.trim());

        input.type = type;
        input.name = name;
        input.required = !optional;
        input.id = `modal-popup-input-${index}`;
        label.htmlFor = input.id;
        
        if (value)
            input.value = `${value}`.trim();

        switch (type) {
            case 'checkbox':
            case 'radio':
                input.checked = !!checked;
                label.append(input, text);
                break;

            case 'number':
                input.min = minMax?.[0] ?? '';
                input.max = minMax?.[1] ?? '';
            default:
                input.placeholder = input.required ? 'Required' : 'Optional';
                label.append(text, input);
                break;
        }

        div.append(label);
        return div;
    }

    /**
     * @param {KeyboardEvent} event 
     * @param {boolean} event.shiftKey
     */
    #focusTrap({ shiftKey }) {
        if (!this.#focusTargets?.length)
            return;

        if (this.#focusTargets.length === 1) {
            this.#focusTargets[0].focus();
            return;
        }

        const activeIndex = this.#focusTargets.indexOf(document.activeElement);

        if (shiftKey) {
            if (activeIndex < 1) {
                this.#focusTargets.at(-1).focus();
                return;
            }

            this.#focusTargets.at(activeIndex-1).focus();
            return;
        }

        if (activeIndex === this.#focusTargets.length - 1) {
            this.#focusTargets[0].focus();
            return;
        }

        this.#focusTargets[activeIndex + 1].focus();
        return;
    }

    /** @param {KeyboardEvent} event */
    #keydownCapture = (event) => {
        switch (event.key) {
            case 'Tab':
                event.preventDefault();
                this.#focusTrap(event);
                return;

            case 'Escape':
                event.preventDefault();
                this.close();
                return;
        }
    }
}

customElements.define('modal-popup-component', ModalPopupComponent);

/** @type {ModalPopupComponent} */
const modalPopupComponent = document.querySelector('modal-popup-component');

/**
 * @typedef PopupInput
 * @type {object}
 * @property {'contenteditable'|'text'|'number'|'url'|'radio'|'checkbox'} type
 * @property {string} name
 * @property {string} labelText
 * @property {string|number} [value]
 * @property {[number, number]} minMax
 * @property {Node[]} [content]
 * @property {boolean} [checked]
 * @property {boolean} [optional]
 */

/**
 * @typedef PopupButton
 * @type {object}
 * @property {string} [text]
 * @property {'primary'|'secondary'|'warn'} [type]
 * @property {boolean} [noValidation]
 * @property {boolean} [quickCancel]
 * @property {(inputData?: FormData) => void} [callbackFn]
 */

class ContentLinkElement extends HTMLElement {
    #shadowroot;
    #content;
    #iconWrapper;
    #textWrapper;

    constructor() {
        super();
        this.#onClick = this.#onClick.bind(this);
        this.#onIconKeyDown = this.#onIconKeyDown.bind(this);

        this.#shadowroot = this.attachShadow({mode: 'closed'});
        this.#content = document.createElement('span');
        this.#content.contentEditable = 'false';
        this.#content.classList.add('content');
        this.#iconWrapper = document.createElement('span');
        this.#iconWrapper.classList.add('svg');
        this.#iconWrapper.append(SVG.fromSymbol('#svg-link', '1em', '1em'))
        this.#textWrapper = document.createElement('span');
        this.#textWrapper.classList.add('text');
        this.#content.append(this.#iconWrapper, this.#textWrapper);
        this.#shadowroot.append(this.#content);

        this.addEventListener('click', this.#onClick);
        this.#iconWrapper.addEventListener('keydown', this.#onIconKeyDown);

        const stylesheet = new CSSStyleSheet();
        stylesheet.replaceSync(`
            :host {
                display: inline;
                font-size: inherit;
                cursor: pointer;
                user-select: none;
            }
            
            .content {
                display: inline flex;
                transition: padding 0.1s;
            }
                
            .content:hover
            .content:focus-within {
                padding-inline-end: 0.5em;
            }

            .svg {
                overflow: hidden;
                width: 0;
                opacity: 0;
                transition-property: width, opacity;
                transition-duration: 0.1s, 0.25s;
            }
            .content:hover .svg,
            .content:focus-within .svg {
                width: 1em;
                opacity: 1;
            }

            .text[contenteditable] {
                cursor: text;
            }
        `);
        this.#shadowroot.adoptedStyleSheets.push(stylesheet);
    }

    connectedCallback() {
        this.#content.tabIndex = 0;
        this.#iconWrapper.tabIndex = 0;
        this.#textWrapper.tabIndex = 0;
        this.#iconWrapper.title = 'Click to edit link properties. Ctrl + click to open hyperlink.'
        this.#iconWrapper.ariaLabel = 'Press enter to edit link properties. Ctrl + enter to open hyperlink.';
        this.#textWrapper.title = 'Click to edit link text. Ctrl + click to open hyperlink.';
        this.#textWrapper.ariaLabel = 'Press enter or start typing to edit link text. Ctrl + enter to open hyperlink.';
        this.#textWrapper.replaceChildren(...this.cloneNode(true).childNodes);
    }

    disconnectedCallback() {}

    /** @param {PointerEvent} event  */
    #onClick = (event) => {
        event.stopPropagation();
        this.#openOrEdit(event);
    }
    /** @param {PointerEvent|KeyboardEvent} event */
    #openOrEdit(event) {
        const eventKeys = ModifierKeys.eventKeys(event);

        switch (eventKeys) {
            case ModifierKeys.CTRL:
                try {
                    window.open(this.dataset.href, '_blank');
                }
                catch (err) {
                    // Mark element as erroneous
                }
                break;

            case ModifierKeys.NONE:
                const content = [...this.#textWrapper.cloneNode(true).childNodes];

                modalPopupComponent.create({
                    title: 'Edit link',
                    inputs: [
                        { type: 'contenteditable', labelText: 'Text:', name: 'text', content: content },
                        { type: 'url', labelText: 'Link:', name: 'url', value: this.dataset.href },
                        { type: 'text', labelText: 'Title:', name: 'title', value: this.dataset.title }
                    ],
                    buttons: [
                        { type: 'warn', text: 'Remove', noValidation: true, callbackFn: () => {
                            this.replaceWith(...this.#textWrapper.childNodes);
                        } },
                        { type: 'primary', text: 'Save', callbackFn: (formData) => {
                            this.#textWrapper.innerHTML = formData.get('text').toString();
                            this.dataset.href = formData.get('url').toString();
                            this.dataset.title = formData.get('title').toString();
                            this.dataset.ariaLabel = this.dataset.title;
                        } },
                        { type: 'secondary', text: 'Cancel', noValidation: true, quickCancel: true }
                    ]
                });
                break;
        }
    }

    /** @param {KeyboardEvent} event */
    #onIconKeyDown = (event) => {
        event.stopPropagation();

        if (event.key !== 'Enter' && event.key !== 'Return')
            return;

        this.#openOrEdit(event);
    }
}

customElements.define('content-link', ContentLinkElement);


/* IMPORT: /js/utilities/content-text-formatter.js */




/* IMPORT: /js/custom-elements/content-editor/content-toolbar-element.js */



/* IMPORT: /js/custom-elements/content-editor/content-container-element.js */



/* IMPORT: /js/framework/custom-elements/content-editable.js */



class ContentContainerElement extends HTMLElement {
    /** @type {boolean} */ #isSetup = false;
    /** @type {HTMLHeadingElement} */ #heading = null;
    /** @type {2|3|4|5|6} */ #headingLevel = 0;

    get hasHeading() { return !!this.#heading; }

    get headingLevel() { return this.#headingLevel; }

    /** @type {'row'|'column'} */
    get contentDirection() { return this.dataset.contentDirection || 'column'; }
    set contentDirection(val) { this.dataset.contentDirection = (val === 'row') ? 'row' : 'column'; }

    constructor() { super(); }

    connectedCallback() {
        this.setAttribute('tabindex', '0');
    }

    disconnectedCallback() {}

    decreaseHeadingLevel() {
        this.#headingLevel--;

        if (this.#heading)
            this.#addOrReplaceHeading();
    }

    increaseHeadingLevel() {
        this.#headingLevel++;

        if (this.#heading)
            this.#addOrReplaceHeading();
    }

    removeHeading() {
        if (!this.#heading)
            return;

        this.#headingLevel--;
        /** @type {NodeListOf<ContentContainerElement>} */
        const descendants = this.querySelectorAll(customElements.getName(ContentContainerElement));
        descendants.forEach(container => container.decreaseHeadingLevel());

        this.#heading.remove();
        this.#heading = null;
    }

    setHeading() {
        if (!this.#isValidHeadingLevel())
            return console.error(`Cannot add heading while at invalid heading level (${this.#headingLevel})`);

        if (!this.#heading) {
            this.#headingLevel++;
            /** @type {NodeListOf<ContentContainerElement>} */
            const descendants = this.querySelectorAll(customElements.getName(ContentContainerElement));
            descendants.forEach(container => container.increaseHeadingLevel());
        }

        this.#addOrReplaceHeading();
    }

    toggleContentDirection() {
        this.contentDirection = (this.contentDirection === 'row')
            ? 'column'
            : 'row';

        return this.contentDirection;
    }

    #addOrReplaceHeading() {
        const newHeading = this.#isValidHeadingLevel()
            ? document.createElement(`h${this.#headingLevel}`)
            : document.createElement('content-invalid-heading');
        newHeading.textContent = this.#heading?.textContent;
        this.#heading?.remove();
        this.#heading = newHeading;
        this.prepend(newHeading);


        newHeading.addEventListener('click', () => {
            if (!newHeading.isContentEditable)
                newHeading.contentEditable = ContentEditable.PLAINTEXT_ONLY;
        });

        newHeading.addEventListener('keypress', () => {
            if (!newHeading.isContentEditable)
                newHeading.contentEditable = ContentEditable.PLAINTEXT_ONLY;
        });

        newHeading.addEventListener('keydown', event => {
            event.stopPropagation();

            if (event.key === 'Enter' || event.key === 'Return')
                event.preventDefault();
        });

        newHeading.addEventListener('paste', event => {
            event.preventDefault();

            if (!newHeading.isContentEditable)
                return;

            const pasteText = event.clipboardData.getData('text').replaceAll("\n", ' ');
            const selection = getSelection();

            if (!newHeading.contains(selection.anchorNode) || !newHeading.contains(selection.focusNode)) {
                newHeading.textContent += pasteText;
                selection.setPosition(newHeading, newHeading.childNodes.length);
                return;
            }

            selection.deleteFromDocument();
            selection.getRangeAt(0).insertNode(document.createTextNode(pasteText));
            selection.collapseToEnd();
        });

        newHeading.addEventListener('blur', () => {
            if (!newHeading.textContent.trim())
                this.removeHeading();

            newHeading.contentEditable = ContentEditable.INHERIT;
        });

        newHeading.tabIndex = 0;
        newHeading.contentEditable = ContentEditable.PLAINTEXT_ONLY;
        newHeading.focus();
    }

    /** @param {number} headingLevel  */
    setup(headingLevel) {
        if (this.#isSetup) {
            console.error('Cannot setup ContentContainerElement more than once');
            return;
        }
        this.#isSetup = true;

        this.#headingLevel = Math.floor(Number(headingLevel));
        if (!this.#isValidHeadingLevel())
            this.#headingLevel = 0;
    }

    #isValidHeadingLevel() {
        return Number.isInteger(this.#headingLevel)
            && this.#headingLevel >= 2
            && this.#headingLevel <= 6;
    }
}

customElements.define('content-container', ContentContainerElement);


/* IMPORT: /js/utilities/emitter.js */

/** @template T */
class Emitter {
    /** @type {Listener[]} */ #listeners = [];
    /** @type {T} */ #value;

    /** @param {T} value  */
    constructor(value) {
        this.#value = value;
    }

    /**
     * Subscribes to the first change of the value/object, then automatically unsubscribes
     * 
     * @param {Object} callbacks
     * @param {( (value: T) => void )} callbacks.next
     * @param {( (index: Number, value: any) => void )} callbacks.nextIndexed
     */
    first({next, nextIndexed}) {
        const listener = new Listener(this, {next, nextIndexed}, { getOnce: true });
        this.#listeners.push(listener);
    }

    /**
     * Gets the entire value/object, or a value within an array
     * 
     * @param {(Number|undefined)} arrayIndex 
     * @returns {T}
     */
    getValue(arrayIndex = undefined) {
        if (typeof arrayIndex === 'number') {
            if (!Array.isArray(this.#value))
                throw new Error('Index provided for non-array');

            return this.#value[arrayIndex];
        }

        return this.#value;
    }

    /**
     * Sets the entire value/object, or a value within an array
     * 
     * @param {T} value 
     * @param {(Number|undefined)} arrayIndex 
     */
    setValue(value, arrayIndex = undefined) {
        let isUnchanged = false;

        if (typeof arrayIndex === 'number') {
            if (!Array.isArray(this.#value))
                throw new Error('Index provided for non-array');

            if (this.#value[arrayIndex] === value)
                isUnchanged = true;

            this.#value[arrayIndex] = value;


            for (const listener of this.#listeners) {
                if (isUnchanged && !listener.wantsUnchanged)
                    continue;

                listener.nextIndexed(arrayIndex, this.#value[arrayIndex]);
            }

            return;
        }

        if (this.#value === value)
            isUnchanged = true;

        this.#value = value;

        for (const listener of this.#listeners) {
            if (isUnchanged && !listener.wantsUnchanged)
                continue;

            listener.next(this.#value);
        }
    }

    /**
     * Subscribes to changes of the whole value/object, to values within an array, or both
     * 
     * @param {object} callbacks
     * @param {((value: T) => void)} callbacks.next
     * @param {((index: Number, value: any) => void)} callbacks.nextIndexed
     * @param {{getCurrent: boolean, getUnchanged: boolean}} options
     * @returns {Listener}
     */
    subscribe({next, nextIndexed} /*{ error, complete }*/, { getCurrent, getUnchanged } = {}) {
        const listener = new Listener(this, { next, nextIndexed }, { getUnchanged });
        this.#listeners.push(listener);

        if (getCurrent)
            listener.next(this.#value);

        return listener;
    }

    /** @param {Listener} listener */
    unsubscribe(listener) {
        this.#listeners = this.#listeners.filter(sub => sub !== listener);
    }
}

class Listener {
    #emitter;
    #onNext;
    #onNextIndexed;
    #wantsOnce = false;
    #wantsUnchanged = false;

    #paused = false;

    get wantsUnchanged() {
        return this.#wantsUnchanged;
    }

    /**
     * @param {Emitter} emitter 
     * @param {Object} callbacks
     * @param {(Function|undefined)} callbacks.next 
     * @param {(Function|undefined)} callbacks.nextIndexed 
     * @param {{getOnce: boolean, getUnchanged: boolean}} options
     */
    constructor(emitter, { next, nextIndexed }, { getOnce, getUnchanged } = {}) {
        this.#emitter = emitter;

        if (getOnce && typeof getOnce === 'boolean')
            this.#wantsOnce = getOnce;

        if (getUnchanged && typeof getUnchanged === 'boolean')
            this.#wantsUnchanged = getUnchanged;

        if (next && typeof next === 'function')
            this.#onNext = next;

        if (nextIndexed && typeof nextIndexed === 'function')
            this.#onNextIndexed = nextIndexed;
    }

    /** @param {T} value  */
    next(value) {
        if (this.#paused)
            return;

        this.#onNext?.call(this, value);
        this.#wantsOnce && this.unsubscribe();
    }

    /**
     * @param {Number} index
     * @param {any} value 
     */
    nextIndexed(index, value) {
        if (this.#paused)
            return;

        this.#onNextIndexed?.call(this, index, value);
        this.#wantsOnce && this.unsubscribe();
    }

    pause() {
        this.#paused = true;
    }

    unpause() {
        this.#paused = false;
    }

    unsubscribe() {
        this.#emitter.unsubscribe(this);
    }
}


/* IMPORT: /js/utilities/svg.utility.js */



class ContentToolbarElement extends HTMLElement {
    #isSetup = false;
    #shadowRoot;
    
    /** @type {HTMLButtonElement} */ #btnContainer;
    /** @type {HTMLButtonElement} */ #btnDirection;
    /** @type {HTMLButtonElement} */ #btnDivider;
    /** @type {HTMLButtonElement[]} */ #btnHeadings;
    /** @type {HTMLButtonElement} */ #btnListOrdered;
    /** @type {HTMLButtonElement} */ #btnListUnordered;
    /** @type {HTMLButtonElement} */ #btnRemove;
    /** @type {HTMLButtonElement} */ #btnTable;
    /** @type {HTMLButtonElement} */ #btnText;

    /** @type {Emitter<ButtonLabels>} */ #labels = new Emitter(null);

    constructor() {
        super();
        this.#shadowRoot = this.attachShadow({ mode: 'closed'});
    }

    connectedCallback() {
        if (this.#isSetup) {
            this.updateConfiguration();
            return;
        }

        this.#isSetup = true;

        const shadowRoot = this.#shadowRoot;

        const labels = this.#labels.getValue();

        if (!labels)
            return console.error('Content Toolbar button labels not set when connected to DOM');
        
        this.#btnContainer = SVG.createButton({
            defaultState: {title: labels.content.create, symbolId: '#svg-add-box'},
            onClick: () => this.#dispatchEvent('content-add'),
            appendTo: shadowRoot
        });

        this.#btnHeadings = [2, 3, 4, 5, 6].map(level =>
            SVG.createButton({
                defaultState: { title: labels.heading.replace('%n', level), symbolId: `#svg-heading-${level}`},
                onClick: () => this.#dispatchEvent('content-heading'),
                appendTo: shadowRoot
            })
        );

        this.#btnText = SVG.createButton({
            defaultState: {title: labels.text, symbolId: '#svg-text-snippet'},
            onClick: () => this.#dispatchEvent('content-text'),
            appendTo: shadowRoot
        });

        this.#btnListUnordered = SVG.createButton({
            defaultState: {title: labels.list.unordered, symbolId: '#svg-list-unordered' },
            onClick: () => this.#dispatchEvent('content-list', () => ({ type: 'ul '})),
            appendTo: shadowRoot
        });
        this.#btnListOrdered = SVG.createButton({
            defaultState: {title: labels.list.ordered, symbolId: '#svg-list-ordered' },
            onClick: () => this.#dispatchEvent('content-list', () => ({ type: 'ol '})),
            appendTo: shadowRoot
        });

        this.#btnTable = SVG.createButton({
            defaultState: {title: labels.table, symbolId: '#svg-table'},
            onClick: () => this.#dispatchEvent('content-table'),
            appendTo: shadowRoot
        });

        this.#btnDirection = SVG.createButton({
            defaultState: {title: labels.content.columns, symbolId: '#svg-content-columns'},
            activeState: {title: labels.content.rows, symbolId: '#svg-content-rows'},
            onClick: () => {
                if (!(this.parentElement instanceof ContentContainerElement))
                    return;

                const newMode = this.parentElement.toggleContentDirection();
                this.#updateBtnDirection(newMode === 'row');
            },
            appendTo: shadowRoot
        });

        this.#btnRemove = SVG.createButton({
            defaultState: {title: labels.content.remove, symbolId: '#svg-delete'},
            onClick: () => this.#dispatchEvent('content-remove'),
            appendTo: shadowRoot
        });

        this.#btnDivider = SVG.createButton({
            defaultState: {title: labels.content.divider, symbolId: '#svg-page-break'},
            onClick: () => this.#dispatchEvent('content-divide'),
            appendTo: shadowRoot
        });

        this.#labels.subscribe({next: labels => {
            const headings = this.#btnHeadings.map((btn, idx) => {
                return [ btn, labels.heading.replace('%n', idx+2) ]
            });

            this.#setButtonLabels(
                [ this.#btnContainer, labels.content.create ],
                [ this.#btnDirection, labels.content.columns, labels.content.rows ],
                [ this.#btnDivider, labels.content.divider ],
                [ this.#btnListOrdered, labels.list.ordered ],
                [ this.#btnListUnordered, labels.list.unordered ],
                [ this.#btnRemove, labels.content.remove ],
                [ this.#btnTable, labels.table ],
                [ this.#btnText, labels.text ],
                ...headings
            );
        }});

        const css = new CSSStyleSheet();

        css.replaceSync(`
            :host {
                display: block flex;
                width: fit-content;
                height: fit-content;
                padding: var(--size-s);
                gap: var(--size-xs);
            }

            [hidden] {
                display: none;
            }

            :focus-visible,
            :-moz-focusring {
                --_focus-color: var(--clr-primary-dark);
                outline: var(--_focus-width) var(--_focus-style) var(--_focus-color);
            }

            button {
                display: inline flex;
                flex-direction: row;
                justify-content: center;
                align-items: center;
                cursor: pointer;

                &.active .inactive-content,
                &:not(.active) .active-content {
                    display: none;
                }
            }
        `);
        this.#shadowRoot.adoptedStyleSheets.push(css);
        this.updateConfiguration();
    }

    disconnectedCallback() {}

    /** @param {ButtonLabels} labels */
    setButtonLabels(labels) {
        this.#labels.setValue(labels);
    }

    updateConfiguration() {
        /** @type {ContentEditorComponent|ContentContainerElement} */
        const parent = this.parentElement;
        const inContainer = parent instanceof ContentContainerElement;

        this.#btnHeadings.forEach((btn, index) => {
            btn.hidden = !inContainer
                || parent.hasHeading
                || this !== this.parentElement.firstChild
                || parent.headingLevel !== index + 1;
        });
        this.#btnDirection.hidden = !inContainer;
        this.#btnRemove.hidden = !inContainer;
        this.#btnDivider.hidden = inContainer;

        if (inContainer)
            this.#updateBtnDirection(parent.contentDirection === 'row');
    }

    /**
     * 
     * @param {string} eventName 
     * @param {() => any} [detail] Returns the value that goes into the detail property
     */
    #dispatchEvent(eventName, detail = null) {
        this.dispatchEvent(new CustomEvent(eventName, {
            bubbles: true,
            detail: detail?.call(this)
        }));
    }

    /**
     * @param {...[HTMLButtonElement, string, string?]} buttonData
     */
    #setButtonLabels(...buttonData) {
        for (const [ button, defaultLabel, activeLabel ] of buttonData) {
            const isToggle = !!activeLabel;
            const isActive = isToggle && button.classList.contains('active');

            if (isToggle) {
                button.dataset.titleActive = activeLabel;
                button.dataset.titleInactive = defaultLabel;
            }

            button.title = isActive ? activeLabel : defaultLabel;
            button.ariaLabel = isActive ? activeLabel : defaultLabel;
        }
    }

    /** @param {boolean} active  */
    #updateBtnDirection(active) {
        this.#btnDirection.classList.toggle('active', active);

        const newTitle = active
            ? this.#btnDirection.dataset.titleActive
            : this.#btnDirection.dataset.titleInactive;
        this.#btnDirection.title = newTitle;
        this.#btnDirection.ariaLabel = newTitle;
    }
}

customElements.define('content-toolbar', ContentToolbarElement);

/**
 * @typedef ButtonLabels
 * @property {object} content
 * @property {string} content.create 
 * @property {string} content.remove 
 * @property {string} content.columns 
 * @property {string} content.rows 
 * @property {string} content.divider 
 * @property {string} heading 
 * @property {string} text 
 * @property {object} list
 * @property {string} list.ordered 
 * @property {string} list.unordered 
 * @property {string} table 
 */


/* IMPORT: /js/utilities/modifier-keys.utility.js */




/* IMPORT: /js/utilities/svg.utility.js */




/* IMPORT: /js/utilities/string.utility.js */

/**
 * Returns an identical string with the first character changed to uppercase
 * @param {string} text 
 * @returns {string}
 */
function firstCharToLowerCase(text) {
    return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Returns an identical string with the first character changed to uppercase
 * @param {string} text 
 * @returns {string}
 */
function firstCharToUpperCase(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * @param {string} text 
 * @param {'pascal' | 'snake' | 'kebab'} oldCase 
 * @returns {string}
 */
function toCamelCase(text, oldCase) {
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


/* IMPORT: /js/components/modal-popup-component.js */



class ContentEditable extends HTMLElement {
    static INHERIT = Object.freeze('inherit');
    static TRUE = Object.freeze('true');
    static FALSE = Object.freeze('false');
    static PLAINTEXT_ONLY = Object.freeze('plaintext-only');

    #isSetup = false;

    #clipboard;
    /** @type {HTMLElement} */ #content;
    /** @type {HTMLElement} */ #editable;
    #formatter;
    #mutationObserver;
    #placeholderStyleSheet;
    #shadowRoot;

    #toolbar;
    /** @type {Object.<string, HTMLButtonElement>} */ #tagButtons = {};

    #modalAccess = false;

    #allowedContentTypes;
    #subContentType;

    #advancedMode;
    /** @type {Object.<string, { name: string, attributes: string[] }>} */ #validInlineTags = {};
    /** @type {Object.<string, { name: string, attributes: string[] }>} */ #validBlockTags = {};

    get contentType() { return this.#content.localName; }
    get contentHTML() { return this.#content.innerHTML; }
    get contentText() { return this.#content.textContent; }

    /**
     * @param {string[]} contentTypes Allowed types (localNames) of the content element
     * @param  {string|null} [subContentType] One or more children of this type are needed in the content element
     */
    constructor(contentTypes, subContentType = null, advancedMode = true) {
        super();
        this.#handleKeyboardCommands = this.#handleKeyboardCommands.bind(this);
        this.#handleSelectionChange = this.#handleSelectionChange.bind(this);

        this.#allowedContentTypes = [...contentTypes];
        this.#subContentType = subContentType || null;
        this.#advancedMode = !!advancedMode;

        this.#mutationObserver = new MutationObserver(() => {
            this.dispatchEvent(new Event('change', { bubbles: true }));
        });

        this.#shadowRoot = this.attachShadow({ mode: 'closed' });
        this.setType(contentTypes[0]);
        this.#shadowRoot.append(this.#content);

        this.#formatter = new ContentTextFormatter(this.#content);
        this.#clipboard = new ContentClipboardManager(this.#content, this.#validInlineTags);

        this.#toolbar = document.createElement('editable-toolbar');
        this.#shadowRoot.append(this.#toolbar);

        this._addCSS(`
            :focus-visible,
            :-moz-focusring {
                --_focus-color: var(--clr-primary-dark);
                outline: var(--_focus-width) var(--_focus-style) var(--_focus-color);
            }

            :host {
                cursor: default;
            }

            ${this.#subContentType || `:is(${this.#allowedContentTypes.join(', ')})`} {
                cursor: pointer;

                &[contenteditable="true"],
                &[contenteditable="plaintext-only"] {
                    cursor: text;
                }
            }

            editable-toolbar {
                display: none;
                gap: var(--size-s);
            }
            
            toolbar-group {
                display: block flex;
                gap: var(--size-xs);
            }

            editable-toolbar,
            toolbar-group {
                width: fit-content;
                height: fit-content;
                padding-block: var(--size-s);
            }

            editable-toolbar:focus-within,
            :is(${this.#allowedContentTypes.join(', ')}):focus-within + editable-toolbar {
                display: block flex;
            }

            select {
                font-size: var(--size-m);
            }

            button {
                display: inline flex;
                flex-direction: row;
                justify-content: center;
                align-items: center;
                cursor: pointer;

                &.active {
                    background-color: var(--clr-primary);
                }

                &.active .inactive-content,
                &:not(.active) .active-content {
                    display: none;
                }
            }
        `);

        this.#placeholderStyleSheet = new CSSStyleSheet();
        this.#shadowRoot.adoptedStyleSheets.push(this.#placeholderStyleSheet);
    }

    connectedCallback() {
        if (this.#isSetup)
            return;

        if (this.childNodes.length) {
            this.#content.replaceChildren(...this.childNodes);
        }

        this.#setupToolbar();

        this.#isSetup = true;
    }

    disconnectedCallback() {}

    /** @param  {...Node} nodes */
    appendWithin(...nodes) {
        if (!nodes?.length)
            return;

        this.#content.append(...nodes);
    }

    /**
     * @param {boolean} toEnd 
     * @param {number} offset 
     */
    focusWithin(toEnd = true, offset = 0) {
        this.#focusWithin(this.#content, { toEnd, offset });
    }

    /**
     * @param {string} regular 
     * @param {string} focused 
     */
    setPlaceholderText(regular, focused) {
        this.#placeholderStyleSheet.replaceSync(`
            ${this.#subContentType || `:is(${this.#allowedContentTypes.join(', ')})`} {
                &:empty,
                &:has(> :only-child:empty) {
                    &::after {
                        content: '${regular}';
                        opacity: 0.5;
                        pointer-events: none;
                    }
                    &:focus::after {
                        content: '${focused}';
                    }
                }
            }
        `);

        this.ariaLabel = focused || regular || null;
    }

    /**
     * @param {string} contentType The type (localName) of the content element
     */
    setType(contentType) {
        if (contentType.toLowerCase() === this.#content?.localName)
            return;

        if (!this.#allowedContentTypes.includes(contentType))
            return;

        const content = document.createElement(contentType);
        content.tabIndex = 0;

        content.addEventListener('click', event => {
            const content = this.#content;

            if (!this.#subContentType)
                return this.#activate({ event });
            
            const childTarget = Array.from(this.#content.children).find(element => element.contains(event.target));

            if (childTarget !== this.#editable)
                this.#focusWithin(childTarget);
        });

        content.addEventListener('keypress', event => {
            event.stopPropagation();

            if (!this.#subContentType)    
                return this.#activate({ event });
            
            const childTarget = Array.from(this.#content.children).find(element => element.contains(event.target));
            
            if (childTarget !== this.#editable)
                this.#focusWithin(childTarget);
        });

        this.addEventListener('blur', event => {
            event.stopPropagation();
            if (this.#modalAccess)
                return;

            this.#deactivate();
        });

        this.#mutationObserver.disconnect();

        if (this.#content?.childNodes.length)
            content.append(...this.#content.childNodes);
        else if (this.#subContentType)
            content.append(document.createElement(this.#subContentType));

        this.#content?.replaceWith(content);
        this.#content = content;

        this.#mutationObserver.observe(content, {
            characterData: true,
            childList: true,
            subtree: true
        });
    }

    /** 
     * @param {Object.<string, { name: string, attributes: string[] }>} validInlineTags 
     * @param {Object.<string, { name: string, attributes: string[] }>} validBlockTags 
     */
    setValidInlineTags(validInlineTags, validBlockTags) {
        this.#validInlineTags = validInlineTags;
        this.#validBlockTags = validBlockTags;
        this.#clipboard.setValidInlineTags(validInlineTags);
    }

    /** @param {string} css */
    _addCSS(css) {
        const stylesheet = new CSSStyleSheet();
        stylesheet.replaceSync(css);
        this.#shadowRoot.adoptedStyleSheets.push(stylesheet);
    }

    
    /**
     * 
     * @param {object} param0 
     * @param {HTMLElement} [param0.element]
     * @param {Event} [param0.event]
     * @returns 
     */
    #activate({element, event} = {}) {
        /** @type {HTMLElement} */
        const newEditable = element ?? (
            this.#subContentType
                ? this.#content.firstChild
                : this.#content
        );

        if (newEditable.contentEditable === ContentEditable.TRUE)
            return;

        this.#deactivate();
        this.#editable = newEditable;
        newEditable.contentEditable = ContentEditable.TRUE;
        
        if (!newEditable.firstChild)
            newEditable.append(document.createTextNode(''));

        const contentLinks = newEditable.querySelectorAll(customElements.getName(ContentLinkElement));
        for (const link of contentLinks) {
            
            if ( !link.previousSibling
                || (link.previousSibling instanceof Text && !link.previousSibling.textContent.trim())
                || link.previousSibling instanceof ContentLinkElement ) {
                const span = document.createElement('span');
                span.append(document.createTextNode(''));
                link.before(span);
            }
            
            if ( !link.nextSibling
                || (link.nextSibling instanceof Text && !link.nextSibling.textContent.trim())
                || link.nextSibling instanceof ContentLinkElement) {
                const span = document.createElement('span');
                span.append(document.createTextNode(''));
                link.after(span);
            }
        }

        const selection = getSelection();
        if (selection.anchorNode === newEditable) {
            let lastChild = newEditable.lastChild;
            while (lastChild.lastChild) {
                lastChild = lastChild.lastChild;
            }
            
            if (lastChild instanceof HTMLElement) {
                const text = document.createTextNode('');
                lastChild.append(text);
                lastChild = text;
            }

            selection.setPosition(lastChild, lastChild.textContent.length);
        }
        
        const subContainer = this.#subContentType ? newEditable : null;
        this.#clipboard.setSubContainer(subContainer);
        this.#formatter.setSubContainer(subContainer);
        
        this.#handleSelectionChange();
        document.addEventListener('selectionchange', this.#handleSelectionChange);
        newEditable.addEventListener('keydown', this.#handleKeyboardCommands);
    }

    #createLink() {
        if (!this.#editable.textContent.trim())
            return;

        const selection = getSelection();
        let savedRange = null;

        if (selection.isCollapsed && this.#formatter.isInsideAWord(selection)) {
            savedRange = selection.getRangeAt(0);
            this.#formatter.selectWord(selection);
        }

        if (!selection.toString().trim())
            return;

        const ranges = this.#formatter.getRanges(selection);

        this.#modalAccess = true;
        modalPopupComponent.create({
            title: 'Add link',
            inputs: [
                { type: 'url', labelText: 'Link:', name: 'url' },
                { type: 'text', labelText: 'Title:', name: 'title' }
            ],
            buttons: [
                { type: 'primary', text: 'Add', callbackFn: (inputData) => {
                    selection.removeAllRanges();
                    for (const range of ranges)
                        selection.addRange(range);

                    const contentLinks = this.#formatter.applyContentLinks(selection, {
                        'data-href': inputData.get('url').toString(),
                        'data-title': inputData.get('title').toString(),
                        'data-aria-label': inputData.get('title').toString()
                    });
                    this.#modalAccess = false;
                    
                    const range = document.createRange();
                    
                    if (contentLinks.length)
                        range.setStartAfter(contentLinks[0]);
                    else
                        range.setStart(this.#editable, 0);
                    range.collapse(true);
                    const text = document.createTextNode('');
                    range.insertNode(text);
                    selection.setPosition(text, 0);
                } },
                { type: 'secondary', text: 'Cancel', noValidation: true, quickCancel: true, callbackFn: (_) => {
                    selection.removeAllRanges();
                    selection.addRange(savedRange);
                    this.#modalAccess = false;
                } }
            ]
        });
    }

    #deactivate() {
        const editable = this.#editable;
        this.#editable = null;

        if (!editable)
            return;

        if (editable.contentEditable === ContentEditable.INHERIT)
            return;

        if (!editable.textContent.trim()) {
            editable.remove();

            if (!this.#content?.textContent.trim())
                this.remove();
            return;
        }

        editable.contentEditable = ContentEditable.INHERIT;
        editable.querySelectorAll('*').forEach(element => {
            if (!element)
                return;

            if (!element.textContent.length && this.#isNonVoidElement(element)) {
                element.remove();
                return;
            }

            const elementName = element.localName;

            if (!Object.hasOwn(this.#validInlineTags, elementName)) {
                element.replaceWith(...element.childNodes);
                return;
            }

            for (const { localName: attribute } of element.attributes) {
                if (!this.#validInlineTags[elementName].attributes.includes(attribute))
                    element.removeAttribute(attribute);
            }

            element.querySelectorAll(elementName)
                .forEach(match => match.replaceWith(...match.childNodes));

            while (elementName === element.nextElementSibling?.localName) {
                const inbetweeners = [];
                let searchNode = element.nextSibling;

                while (searchNode.nodeType === Node.TEXT_NODE) {
                    inbetweeners.push(searchNode);
                    searchNode = searchNode.nextSibling;
                }

                if (inbetweeners.some(text => text.textContent.trim()))
                    break;

                element.append(...inbetweeners);
                element.append(...element.nextElementSibling.childNodes);
                element.nextElementSibling.remove();
            }
        });
        editable.normalize();
        document.removeEventListener('selectionchange', this.#handleSelectionChange);
        editable.removeEventListener('keydown', this.#handleKeyboardCommands);
    }

    /**
     * @param {'new'|'previous'|'next'} type 
     * @param {DocumentFragment} [contents=null] 
     */
    #dispatchEditableEvent(contents = null) {
        this.dispatchEvent(new CustomEvent(this.localName, {
            bubbles: true,
            detail: { after: true, contents: contents }
        }));
    }

    /**
     * @param {HTMLElement} element 
     * @param {{ toEnd: boolean, offset: number }} positionData 
     */
    #focusWithin(element, positionData) {
        if (element === this.#content) {
            if (this.#subContentType)
                element = element.firstElementChild;
        }
        else if (element.localName !== this.#subContentType)
            return console.error('#focusWithin() called with an invalid element');

        this.#activate({ element });
        element.focus();

        if (!positionData)
            return;

        const selection = getSelection();

        if (positionData.toEnd)
            selection.setPosition(
                element.lastChild,
                element.lastChild?.childNodes?.length
                    || element.lastChild?.textContent.length
            );
        else
            selection.setPosition(element.firstChild, 0);

        selection.modify('move', 'backward', 'lineboundary');
        for (let i = 0; i < positionData.offset; i++)
            selection.modify('move', 'forward', 'character');
    }

    /**
     * @param {KeyboardEvent} event 
     */
    #handleContentLinkCollision(event) {
        const selection = getSelection();
        const { anchorNode, anchorOffset } = selection;
        const isLeft = event.key === 'ArrowLeft';
        const sibling = isLeft ? 'previousSibling' : 'nextSibling';
        const child = isLeft ? 'lastChild' : 'firstChild';

        if (isLeft && anchorOffset !== 0)
            return;
        if (!isLeft && anchorNode instanceof Text && anchorOffset !== anchorNode.textContent.length)
            return;

        let searchNode = anchorNode;
        let contentLink = null;

        while (searchNode) {
            if (searchNode[sibling] instanceof ContentLinkElement) {
                contentLink = searchNode[sibling];
                break;
            }

            if (searchNode[sibling] !== null)
                break;

            searchNode = searchNode.parentElement;
        }

        if (!contentLink)
            return;

        const text = document.createTextNode('');

        if (!contentLink[sibling]) {
            if (isLeft)
                contentLink.before(text);
            else
                contentLink.after(text);
        }
        
        let nearestInnermostChild = contentLink[sibling];
        while (nearestInnermostChild[child])
            nearestInnermostChild = nearestInnermostChild[child];

        if (nearestInnermostChild instanceof HTMLElement) {
            if (isLeft)
                nearestInnermostChild.append(text);
            else
                nearestInnermostChild.prepend(text);
            nearestInnermostChild = nearestInnermostChild[child];
        }

        if (!nearestInnermostChild.textContent.trim())
            nearestInnermostChild.textContent = '';

        if (nearestInnermostChild.parentElement === this.#editable) {
            const span = document.createElement('span');
            nearestInnermostChild.after(span);
            span.append(nearestInnermostChild);
        }

        selection.setPosition(
            nearestInnermostChild,
            isLeft
                ? nearestInnermostChild.textContent.length
                : 0
        );
    }

    /** @param {KeyboardEvent} event  */
    #handleKeyboardCommands = (event) => {
        const eventModifiers = ModifierKeys.eventKeys(event);

        switch (eventModifiers) {
            case ModifierKeys.NONE:
                switch (event.key) {
                    case 'Enter':
                    case 'Return':
                        this.#interceptParagraphBreak(event);
                        break;

                    case 'ArrowUp':
                    case 'ArrowDown':
                        this.#interceptVerticalArrowMovement(event);
                        break;

                    case 'ArrowLeft':
                    case 'ArrowRight':
                        this.#handleContentLinkCollision(event)
                        break;
                }
                break;

            case ModifierKeys.CTRL:
                const lowerKey = event.key.toLowerCase();

                switch (lowerKey) {
                    case 'b':
                    case 'i':
                    case 'u':
                        event.preventDefault();
                        event.stopPropagation();
                        this.#formatter.toggleTag(lowerKey);
                        break;

                    default:
                        return;
                }
                break;
        }
    }

    #handleSelectionChange = () => {
        if (this.#modalAccess)
            return;

        for (const tag in this.#tagButtons) {
            this.#tagButtons[tag].classList.toggle('active',
                this.#formatter.checkTag(tag)
            );
        }
    }

    /**
     * @param {KeyboardEvent} event 
     */
    #interceptParagraphBreak(event) {
        event.preventDefault();
        event.stopPropagation();

        if (!this.#advancedMode)
            return;

        const selection = getSelection();
        const ranges = selection.getComposedRanges()
            .map((_, index) => selection.getRangeAt(index))
            .reverse();

        const editable = this.#editable;

        const action = this.#subContentType
            ? (fragment) => {
                const newElement = document.createElement(this.#subContentType);
                newElement.append(fragment);
                editable.after(newElement);
                this.#focusWithin(newElement);
            }
            : (fragment) => {
                this.#dispatchEditableEvent(fragment);
            }

        for (const range of ranges) {
            if (!range.collapsed)
                range.deleteContents();

            range.setEnd(editable, editable.childNodes.length);
            action(range.extractContents());
        }
    }

    /** @param {KeyboardEvent} event */
    #interceptVerticalArrowMovement(event) {
        if (!this.#advancedMode)
            return;

        const neighborAnchor = this.#subContentType
            ? this.#editable
            : this;

        const previousSibling = (neighborAnchor.previousElementSibling instanceof ContentToolbarElement)
            ? neighborAnchor.previousElementSibling.previousElementSibling
            : neighborAnchor.previousElementSibling;
        const nextSibling = (neighborAnchor.nextElementSibling instanceof ContentToolbarElement)
            ? neighborAnchor.nextElementSibling.nextElementSibling
            : neighborAnchor.nextElementSibling;
        
        const toEnd = event.key === 'ArrowUp';
        const [edge, target] = toEnd
            ? ['top', previousSibling]
            : ['bottom', nextSibling];

        if (!target || target.localName !== neighborAnchor.localName)
            return;

        const selection = getSelection();
        const caretBlockPosition = selection.getRangeAt(0).getBoundingClientRect()[edge];
        const elementPosition = this.#editable.getBoundingClientRect()[edge];

        const capEdge = firstCharToUpperCase(edge);
        const style = getComputedStyle(this.#editable);
        const margin = style[`margin${capEdge}`];
        const borderWidth = style[`border${capEdge}Width`];
        const padding = style[`padding${capEdge}`];

        const expectedDifference = [ margin, borderWidth, padding ]
            .map(p => Number(p.split('px')[0]))
            .reduce((accumulator, value) => accumulator + value, 0);
        const result = caretBlockPosition - (elementPosition + expectedDifference);

        const quarterLine = Number(style['lineHeight'].split('px')[0]) * 0.25;

        if (Math.abs(result) > quarterLine)
            return;

        event.preventDefault();

        selection.modify('extend', 'backward', 'lineboundary');
        const offset = selection.toString().length;

        if (target instanceof ContentEditable)
            target.focusWithin(toEnd, offset);
        else
            this.#focusWithin(target, { toEnd, offset });
    }

    /** 
     * @param {HTMLElement} element
     * @param {string} element.localName  */
    #isNonVoidElement({localName}) {
        return document.createElement(localName).outerHTML.includes('</');
    }

    #setupToolbar() {
        const formatting = document.createElement('toolbar-group');

        if (this.#allowedContentTypes.length > 1) {
            const select = document.createElement('select');

            for (const type of this.#allowedContentTypes) {
                const option = document.createElement('option');
                option.value = type;
                option.textContent = this.#validBlockTags[type]?.name ?? type;
                select.append(option);
            }
            select.value = this.contentType;
            select.addEventListener('change', () => this.setType(select.value));
            
            formatting.append(select);
        }

        const tagButtons = this.#tagButtons;

        tagButtons['b'] = SVG.createButton({
            defaultState: {title: 'Bold (Ctrl + B)', symbolId: '#svg-text-bold'},
            onClick: () => this.#formatter.toggleTag('b'),
            appendTo: formatting
        });
        tagButtons['i'] = SVG.createButton({
            defaultState: {title: 'Italics (Ctrl + I)', symbolId: '#svg-text-italics'},
            onClick: () => this.#formatter.toggleTag('i'),
            appendTo: formatting
        });
        tagButtons['u'] = SVG.createButton({
            defaultState: {title: 'Underline (Ctrl + U)', symbolId: '#svg-text-underline'},
            onClick: () => this.#formatter.toggleTag('u'),
            appendTo: formatting
        });
        tagButtons['s'] = SVG.createButton({
            defaultState: {title: 'Strikethrough', symbolId: '#svg-text-strikethrough'},
            onClick: () => this.#formatter.toggleTag('s'),
            appendTo: formatting
        });

        this.#toolbar.append(formatting);

        if (!this.#advancedMode)
            return;

        const links = document.createElement('toolbar-group');

        SVG.createButton({
            defaultState: {title: 'Add link', symbolId: '#svg-link-add'},
            activeState: {title: 'Remove link', symbolId: '#svg-link-remove'},
            onClick: () => this.#createLink(),
            appendTo: links
        });

        this.#toolbar.append(links);
        const clipboard = document.createElement('toolbar-group');

        SVG.createButton({
            defaultState: {title: 'Cut (Ctrl + X)', symbolId: '#svg-content-cut'},
            onClick: () => this.#clipboard.cut(),
            appendTo: clipboard
        });
        SVG.createButton({
            defaultState: {title: 'Copy (Ctrl + C)', symbolId: '#svg-content-copy'},
            onClick: () => this.#clipboard.copy(),
            appendTo: clipboard
        });
        SVG.createButton({
            defaultState: {title: 'Paste (Ctrl + V)\nShift click: paste unformatted (Ctrl + Shift + V)', symbolId: '#svg-content-paste'},
            onClick: () => this.#clipboard.paste(),
            appendTo: clipboard
        });

        this.#toolbar.append(clipboard);
    }
}

/* Constants */


/* IMPORT: ./constants/editor-constants.js */

/** Key-value pairs of lowercase container element tags and their uses in the text editor
 * @type {[string, string][]} */
const containerTagsAndLabels = Object.freeze([
    ['div', 'Default'],
    ['p', 'Paragraph'],
    ['h3', 'Subheading 1'],
    ['h4', 'Subheading 2'],
    ['h5', 'Subheading 3']
]);

/** Array of allowed lowecase container element tags
 * @type {string[]} */
const containerTags = Object.freeze(containerTagsAndLabels.map(([k]) => k));

/** Array of list element tags
 * @type {string[]} */
const listTypeTags = Object.freeze(['ol', 'ul']);

/** Array of allowed lowercase text content element tags
 * @type {string[]} */
const textContentTags = Object.freeze([ 'a', 'b', 'i', 'li', 'u' ]);

/** Array of allowed uppsercase non-text content element tags
 * @type {string[]} */
const nonTextContentTags = Object.freeze([ 'br', 'img-gallery', 'img-wrapper' ]);

/** Complete array of allowed lowercase element tags
 * @type {string[]} */
const tagWhiteList = Object.freeze([...containerTags, ...listTypeTags, ...textContentTags, ...nonTextContentTags]);

/** @type {string[]} */
const textAlignAttributes = Object.freeze([ 'text-left', 'text-center', 'text-right', 'text-justify' ]);

/** A map-like object containing properties for element tags that can have attributes,
 * where the values are arrays of those allowed attributes.
 * */
const allowedAttributes = Object.freeze({
    div: textAlignAttributes,
    p: textAlignAttributes,
    h3: textAlignAttributes,
    h4: textAlignAttributes,
    h5: textAlignAttributes,
    a: [ 'href', 'target', 'title' ],
    'img-gallery': [ 'gallery-id', 'aspect-ratio', 'width', 'transition-time', 'wait-time', 'display-contents' ],
    'img-wrapper': [ 'image-id', 'aspect-ratio', 'width', 'height', 'fullscreen-click', 'display-contents' ]
});

/** @type {Object.<string, string[]>} */
const elementsWithOptions = Object.freeze({
    hr: [ 'delete' ],
    'img-gallery': [ 'aspect-ratio', 'delete', 'transition-time', 'wait-time', 'width' ],
    'img-wrapper': [ 'aspect-ratio', 'delete', 'fullscreen-click', 'height', 'width' ]
});

/** Array of uppercase keys that should have their default behavior even when accompanied by modifier keys
 * @type {string[]} */
const defaultBehaviorKeys = Object.freeze([
    'Control', 'Shift', 'Alt', 'Process', 'CapsLock',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Home', 'End', 'Enter',
    'A', 'C', 'X'
].map(k => k.toUpperCase()));

/** Matches against container tags and their content
 * @type {RegExp} */
const regexMatchContainers = new RegExp(
    '<(?<tag>' +
    containerTags.join('|') +
    ')\\b[ \\w=\\"\\-#;]*>(.*?)(<\\/\\k<tag>>)',
    'i'
); // /<(?<tag>div|h2|p|etc)\b[ \w=\"\-#;]*>(.*?)<\/\k<tag>>/

/** Matches against any attribute text that is not specified in the whitelist
 * @type {RegExp} */
const regexDisallowedAttributes = new RegExp(
    '<(?!(' +
    Object.getOwnPropertyNames(allowedAttributes).join(' )|(') +
    ' ))[a-z][a-z0-9\\-]*( [^>]*)>', 'gi'
);

/** Matches against any elements not in the whitelist
 * @type {RegExp} */
const regexDisallowedElements = new RegExp('(<\/?(?!(' + tagWhiteList.join('|') + ')\\b)([a-z0-9\-]*>))', "gi");

/** Matches against indentations (2+ whitespaces)
 * @type {RegExp} */
const regexIndentations = /\s{2,}/g;


/* IMPORT: ./constants/markup-constants.js */

const MarkupConstants = Object.freeze({
    loadingSpinner: '<svg is-loading width="2em" height="2em"><use xlink:href="#svg-loading" href="#svg-loading"></use></svg>'
});




/* IMPORT: ./constants/meta-constants.js */

const metaConstants = JSON.parse(document.querySelector('meta[name="constants"]').content);
const cookieUserKey = metaConstants.cookieUserKey;
const cookieTokenKey = metaConstants.cookieTokenKey;
const cookieValidatorKey = metaConstants.cookieValidatorKey;
const imageGalleryPath = metaConstants.imageGalleryPath;

/* Enums */


/* IMPORT: /js/enums/published.enum.js */

const Published = Object.freeze({
   Unpublished: 0,
   Published: 1,
   Any: 2
});




/* IMPORT: /js/enums/user-permission.enum.js */

const UserPermission = Object.freeze({
    Configuration: 0,
    Publishing: 1,
    Editing: 2,
    Deleting: 3
});




/* IMPORT: /js/enums/user-role.enum.js */

const UserRole = Object.freeze({
    User: 0,
    Administrator: 1,
    Contributor: 2
});




/* IMPORT: /js/enums/visibility.enum.js */

const Visibility = Object.freeze({
   Hidden: 0,
   Visible: 1,
   Any: 2
});



/* Models */


/* IMPORT: /js/models/configuration.model.js */

class Configuration {
    /**
    * @param {Object} param0 
    * @param {number} param0.id 
    * @param {string} param0.name 
    * @param {string} param0.value 
    * @param {string} param0.configType
    * @param {boolean} param0.isInactive  */
    constructor({ id, name, value, configType, isInactive }) {
        this.id = Number(id);
        this.name = name;
        this.value = value;
        this.configType = configType;
        this.isInactive = isInactive;
    }
}


/* IMPORT: /js/models/selection-data.model.js */

class SelectionData {
    /**
     * 
     * @param {Selection} param0 
     */
    constructor({direction, isCollapsed, anchorNode, anchorOffset, focusNode, focusOffset}) {
        const isForward = direction !== 'backward';
        
        this.isCollapsed = isCollapsed;
        this.startNode = isForward ? anchorNode : focusNode;
        this.startOffset = isForward ? anchorOffset : focusOffset;
        this.endNode = isCollapsed ? this.startNode
            : isForward ? focusNode : anchorNode;
        this.endOffset = isCollapsed ? this.startOffset
            : isForward ? focusOffset : anchorOffset;
    }
}


/* IMPORT: /js/models/undo-data.model.js */

class UndoData {
    /**
     * @param {Object} undoData
     * @param {String} undoData.innerHTML 
     * @param {Number[]} undoData.route 
     * @param {Number} undoData.offset 
     */
    constructor({innerHTML, route, offset}) {
        this.innerHTML = innerHTML;
        this.route = route;
        this.offset = offset;
    }
}


/* IMPORT: /js/models/blog/blog-post-schedule.model.js */

class BlogPostSchedule {
    /**
     * @param {object} param0 
     * @param {int} param0.id 
     * @param {int} param0.blogPostId
     * @param {{date: string, timezone: string}} param0.publishOn*/
    constructor({id, blogPostId, publishOn}) {
        this.id = Number(id);
        this.blogPostId = Number(blogPostId);
        this.publishOn = new Date(publishOn.date + publishOn.timezone);
    }
}


/* IMPORT: /js/models/blog/blog-post.dto.model.js */



/* IMPORT: /js/utilities/format-date.utility.js */

/**
 * 
 * @param {(Date|undefined)} dt 
 * @param {Boolean} millisecondPrecision
 * @returns {string}
 */
function formatDate(dt, millisecondPrecision = false) {
    if (!dt) return '';

    let year = dt.getFullYear().toString().padStart(4, '0');
    let month = (dt.getMonth() + 1).toString().padStart(2, '0');
    let date = dt.getDate().toString().padStart(2, '0');
    let hours = dt.getHours().toString().padStart(2, '0');
    let minutes = dt.getMinutes().toString().padStart(2, '0');
    let seconds = dt.getSeconds().toString().padStart(2, '0');

    let timezone = formatTimezone(dt);

    if (millisecondPrecision)
        return `${year}-${month}-${date} ${hours}:${minutes}:${seconds}.${dt.getMilliseconds()} ${timezone}`;

    return `${year}-${month}-${date} ${hours}:${minutes}:${seconds} ${timezone}`;
}

/**
 * 
 * @param {Date} dt 
 * @returns {string}
 */
function formatTimezone(dt) {
    let offset = dt.getTimezoneOffset();
    let sign = offset < 0 ? '+' : '-';
    offset = Math.abs(offset);
    let hours = Math.floor(offset / 60).toString().padStart(2, '0');
    let minutes = Math.floor(offset % 60).toString().padStart(2, '0');

    return `${sign}${hours}${minutes}`;
}

class BlogPostDTO {
    /**
     * @param {FormData} formData
     */
    constructor(formData) {
        this.id = Number(formData.get('id'));
        this.permalink = formData.get('permalink');
        this.title = formData.get('title');
        this.description = formData.get('description');
        this.contentShort = formData.get('contentShort');
        this.contentRest = formData.get('contentRest') || null;
        this.mastolink = formData.get('mastolink') || null;
        this.isHidden = Boolean(formData.get('isHidden'));
        this.isPinned = Boolean(formData.get('isPinned'));

        const isScheduled = formData.get('isScheduled');
        const scheduledDate = formData.get('scheduledDate');
        const scheduledTime = formData.get('scheduledTime');

        this.scheduledOn = isScheduled && scheduledDate && scheduledTime
            ? `${scheduledDate} ${scheduledTime.slice(0, 5)}:00.000 ${formatTimezone(new Date())}`
            : null;
    }
}


/* IMPORT: /js/models/blog/blog-post.model.js */

class BlogPost {
    /**
     * @param {object} blogPost 
     * @param {number} blogPost.id 
     * @param {number} blogPost.userId 
     * @param {string} blogPost.permalink 
     * @param {string} blogPost.title 
     * @param {string} blogPost.description 
     * @param {string} blogPost.contentShort 
     * @param {string} blogPost.contentRest 
     * @param {string} blogPost.mastolink 
     * @param {boolean} blogPost.isHidden 
     * @param {boolean} blogPost.isPinned 
     * @param {{date: string, timezone: string}} blogPost.publishedOn
     * @param {{date: string, timezone: string}} blogPost.createdOn
     * @param {{date: string, timezone: string}} blogPost.modifiedOn
     */
    constructor({
        id, userId, permalink, title, description, contentShort, contentRest,
        mastolink, isHidden, isPinned, publishedOn,
        createdOn, modifiedOn
    }) {
        this.id = Number(id);
        this.userId = userId ? Number(userId) : null;
        this.permalink = permalink;
        this.title = title;
        this.description = description;
        this.contentShort = contentShort;
        this.contentRest = contentRest;
        this.mastolink = mastolink;
        this.isPinned = Boolean(isPinned);
        this.isHidden = Boolean(isHidden);
        this.publishedOn = publishedOn ? new Date(publishedOn.date + publishedOn.timezone) : undefined;
        this.createdOn = new Date(createdOn.date + createdOn.timezone);
        this.modifiedOn = modifiedOn ? new Date(modifiedOn.date + modifiedOn.timezone) : undefined;
    }
}


/* IMPORT: ./models/pagination.model.js */

class Pagination {
    constructor({page, pageSize, offset, itemCount, pageCount}) {
        this.page = Number(page);
        this.pageSize = Number(pageSize);
        this.offset = Number(offset);
        this.itemCount = Number(itemCount);
        this.pageCount = Number(pageCount);
    }
}


/* IMPORT: /js/models/image-gallery/gallery-images.dto.model.js */

class GalleryImagesDTO {
    /**
     * @param {{galleryId: number, imageIds: number[]}} param0 
     */
    constructor({galleryId, imageIds}) {
        this.galleryId = galleryId;
        this.imageIds = [...imageIds];
    }
}


/* IMPORT: /js/models/image-gallery/gallery.dto.model.js */

class GalleryDTO {
    /** @param {FormData} formData */
    constructor(formData) {
        this.id = Number(formData.get('id') ?? 0);
        this.title = formData.get('title');
        this.description = formData.get('description');
    }
}


/* IMPORT: /js/models/image-gallery/gallery.model.js */

class Gallery {
    /**
     * @param {Object} param0 
     * @param {number} param0.id
     * @param {string} param0.title
     * @param {string} param0.description
     * @param {{date: string, timezone: string}} param0.createdOn
     * @param {?{date: string, timezone: string}} param0.modifiedOn
     * @param {number[]} param0.imageIds
     */
    constructor({id, title, description, createdOn, modifiedOn, imageIds}) {
        this.id = Number(id);
        this.title = title;
        this.description = description;
        this.createdOn = new Date(createdOn.date + createdOn.timezone);
        this.modifiedOn = modifiedOn ? new Date(modifiedOn.date + modifiedOn.timezone) : undefined;
        this.imageIds = imageIds.map(iId => Number(iId));
    }
}


/* IMPORT: /js/models/image-gallery/image.dto.model.js */

class ImageDTO {
    /**
     * @param {FormData} formData 
     */
    constructor(formData) {
        this.id = Number(formData.get('id') ?? 0);
        this.title = formData.get('title');
        this.description = formData.get('description');
    }
}


/* IMPORT: /js/models/image-gallery/image.model.js */

class Image {
    /**
     * @param {Object} param0 
     * @param {number} param0.id
     * @param {string} param0.filename
     * @param {string} param0.title
     * @param {string} param0.description
     * @param {{date: string, timezone: string}} param0.createdOn
     * @param {?{date: string, timezone: string}} param0.modifiedOn
     * @param {number[]} param0.galleryIds
     */
    constructor({id, filename, title, description, createdOn, modifiedOn, galleryIds}) {
        this.id = Number(id);
        this.filename = filename;
        this.title = title;
        this.description = description;
        this.createdOn = new Date(createdOn.date + createdOn.timezone);
        this.modifiedOn = modifiedOn ? new Date(modifiedOn.date + modifiedOn.timezone) : undefined;
        this.galleryIds = galleryIds.map(gId => Number(gId));
    }
}


/* IMPORT: /js/models/user/user-login-request.model.js */

class UserLoginRequest {
    constructor(formData) {
        this.username = formData.get('username');
        this.password = formData.get('password');
        this.persistent = Boolean(formData.get('rememberme'));
    }
}


/* IMPORT: /js/models/user/user-login-response.model.js */

class UserLoginResponse {
    constructor({
        userId, token, validator, expiresOn
    }) {
        this.userId = Number(userId);
        this.token = token;
        this.validator = validator;
        this.expiresOn = expiresOn ? new Date(expiresOn.date + expiresOn.timezone) : null;
    }
}


/* IMPORT: /js/models/user/user.model.js */

class User {
    /**
    * @param {Object} user 
    * @param {string} user.username 
    * @param {string} user.email 
    * @param {number} user.role 
    * @param {{date: string, timezone: string}} user.passwordTimestamp 
    * @param {{date: string, timezone: string}} user.registeredOn 
    * @param {{date: string, timezone: string}} [user.lastLogin] */
    constructor({
        username, email, role, passwordTimestamp, registeredOn, lastLogin
    }) {
        this.username = username;
        this.email = email;
        this.role = role;
        this.passwordTimestamp = new Date(passwordTimestamp.date + passwordTimestamp.timezone);
        this.registeredOn = new Date(registeredOn.date + registeredOn.timezone);
        this.lastLogin = lastLogin ? new Date(lastLogin.date + lastLogin.timezone) : undefined;
    }
}

/* Services */


/* IMPORT: /js/http-client.js */



class HttpClient {
    #baseApiUrl = '/api/';
    #requestTypeCss = 'background-color: red; color: white;';

    constructor() { }

    /**
     * @param {Response} response 
     * @param {string} httpMethod 
     * @returns {Promise<{success: boolean, errors?: string[]|object[], value?: any}>}
     */
    async #responseHandling(response, api, httpMethod) {
        if (!response.ok) {
            console.error(`Error ${response.status}: %c ${httpMethod} %c '${this.#baseApiUrl + api}' failed.`, this.#requestTypeCss);

            try {
                return { success: false, errors: (await response.json()).errors };
            }
            catch (error) {
                return { success: false, errors: [ error.message ] };
            }
        }

        const data = await response.json().catch(
            error => ({
                success: false,
                errors: [ `Failed to parse JSON: ${error.message}` ]
            })
        );

        return data;
    }

    /**
     * Requests data from the API
     * @param {string} api 
     * @param {(number|string)[]} args 
     * @returns {Promise<{success: boolean, errors?: string[]|object[], value?: any}>}
     */
    async get(api, ...args) {
        const queryString = args ? `/${args.join('/')}` : '';

        const response = await fetch(this.#baseApiUrl + api + queryString).catch(
            error => ({
                ok: false,
                errors: [ error.message ]
            })
        );

        return await this.#responseHandling(response, api, 'GET');
    }

    /**
     * Submits new data to the API
     * @param {string} api 
     * @param {any} body 
     * @returns {Promise<{success: boolean, errors?: string[]|object[], value?: any}>}
     */
    async post(api, body = null) {
        const response = await fetch(this.#baseApiUrl + api, {
            method: 'POST',
            body: JSON.stringify(body)
        }).catch(
            error => ({
                ok: false,
                errors: [ error.message ]
            })
        );

        return await this.#responseHandling(response, api, 'POST');
    }

    /**
     * Sends a full object update to the API
     * @param {string} api 
     * @param {any} body 
     * @returns {Promise<{success: boolean, errors?: string[]|object[], value?: any}>}
     */
    async put(api, body) {
        const response = await fetch(this.#baseApiUrl + api, {
            method: 'PUT',
            body: JSON.stringify(body)
        }).catch(
            error => ({
                ok: false,
                errors: [ error.message ]
            })
        );

        return await this.#responseHandling(response, api, 'PUT');
    }

    /**
     * Sends a partial object update to the API
     * @param {string} api 
     * @param {any} body 
     * @returns {Promise<{success: boolean, errors?: string[]|object[], value?: any}>}
     */
    async patch(api, body = null) {
        const response = await fetch(this.#baseApiUrl + api, {
            method: 'PATCH',
            body: JSON.stringify(body)
        }).catch(
            error => ({
                ok: false,
                errors: [ error.message ]
            })
        );

        return await this.#responseHandling(response, api, 'PATCH');
    }

    /**
     * Requests the deletion of data from the API
     * @param {string} api 
     * @param {number|string} identifier
     * @returns {Promise<({success: boolean, errors?: string[]|object[], value?: any})>}
     */
    async delete(api, identifier) {
        if (!identifier)
            throw new Error('Identifier missing in delete call');

        const response = await fetch(this.#baseApiUrl + `${api}/${identifier}`, {
            method: 'DELETE'
        }).catch(
            error => ({
                ok: false,
                errors: [ error.message ]
            })
        );

        return await this.#responseHandling(response, api, 'DELETE');
    }
}
const httpClient = new HttpClient();


/* IMPORT: /js/services/blog-post.service.js */



/* IMPORT: /js/models/blog/blog-post.model.js */




/* IMPORT: /js/models/blog/blog-post.dto.model.js */




/* IMPORT: /js/models/blog/blog-post-schedule.model.js */




/* IMPORT: /js/utilities/emitter.js */




/* IMPORT: /js/models/pagination.model.js */





/* IMPORT: /js/services/api/blog-post-api.service.js */



/* IMPORT: /js/http-client.js */




/* IMPORT: /js/models/blog/blog-post.model.js */




/* IMPORT: /js/models/blog/blog-post.dto.model.js */




/* IMPORT: /js/models/blog/blog-post-schedule.model.js */




/* IMPORT: /js/models/pagination.model.js */





class BlogPostApiService {
    #httpClient;
    #api = {
        draft: 'blog/draft',
        post: 'blog/post',
        posts: 'blog/posts'
    };

    constructor() {
        this.#httpClient = httpClient;
    }

    /**
     * @param {number} id 
     * @returns {Promise<({success: boolean, errors?: string[], value?: BlogPost})>}
     */
    async deleteBlogPost(id) {
        const response = await this.#httpClient.delete(this.#api.post, id);
        
        if (!response.success)
            return false;

        if (!response.value)
            throw new Error('Delete failed to return blog post data');

        response.value = new BlogPost(response.value);

        return response;
    }

    /**
     * @param {number} id 
     * @returns {Promise<(BlogPost|false)>}
     */
    async getBlogPost(id) {
        const response = await this.#httpClient.get(this.#api.post, id);

        if (!response.success)
            return false;

        if (!response.value)
            throw new Error('Get blog post failed to return blog post data');

        return new BlogPost(response.value);
    }

    /**
     * @param {number} page 
     * @param {number} pageSize 
     * @param {...string} adminArgs Additional arguments for getting admin page data
     * @returns {Promise<{blogPosts: BlogPost[], pagination: Pagination}>}  */
    async getBlogPosts(page, pageSize, ...adminArgs) {
        const response = await this.#httpClient.get(this.#api.posts, page, pageSize, ...adminArgs);

        if (!response.success)
            return response;

        return {
            blogPosts: response.value.blogPosts.map(post => new BlogPost(post)),
            pagination: new Pagination(response.value.pagination)
        };
    }

    /**
     * @param {number} id 
     * @returns {Promise<({success: boolean, errors?: string[]|object[]})>}
     */
    async hideBlogPost(id) {
        const response = await this.#httpClient.patch(this.#api.post + `/${id}/hide`);

        if (!response.success)
            return { success: false, errors: response.errors };

        return { success: true };
    }

    /**
     * @param {number} id 
     * @returns {Promise<({success: boolean, errors?: string[]|object[]})>}
     */
    async pinBlogPost(id) {
        const response = await this.#httpClient.patch(this.#api.post + `/${id}/pin`);

        if (!response.success)
            return { success: false, errors: response.errors };

        return { success: true };
    }

    /**
     * @param {BlogPostDTO} blogPostDTO
     * @returns {Promise<({success: boolean, errors?: string[]|object[], value?: { blogPost: BlogPost, schedule: BlogPostSchedule }})>} 
     */
    async postBlogPost(blogPostDTO) {
        const response = await this.#httpClient.post(this.#api.post, blogPostDTO);

        if (!response.success)
            return response;

        if (!response.value.id)
            throw new Error('Create blog post failed to return data');

        if (blogPostDTO.scheduledOn)
            response.value = { schedule: new BlogPostSchedule(response.value) };
        else
            response.value = { blogPost: new BlogPost(response.value) };

        return response;
    }

    /**
     * @param {BlogPostDTO} blogPostDTO 
     * @returns {Promise<({success: boolean, errors?: string[]|object[], value?: BlogPost})>}
     */
    async postDraft(blogPostDTO) {
        const response = await this.#httpClient.post(this.#api.draft, blogPostDTO);

        if (!response.success)
            return response;

        if (!response.value.id)
            throw new Error('Post draft failed to return data');

        response.value = new BlogPost(response.value);

        return response;
    }

    /**
     * @param {number} id 
     * @returns {Promise<({success: boolean, errors?: string[]|object[]})>}
     */
    async publishBlogPost(id) {
        const response = await this.#httpClient.patch(this.#api.post + `/${id}/publish`);

        if (!response.success)
            return { success: false, errors: response.errors };

        return { success: true };
    }

    /**
     * @param {BlogPostDTO} blogPostDTO 
     * @returns {Promise<({success: boolean, errors?: string[]|object[], value?: BlogPost})>}
     */
    async publishDraft(blogPostDTO) {
        const response = await this.#httpClient.put(this.#api.draft + '/publish', blogPostDTO);

        if (!response.success)
            return response;

        if (!response.value.id)
            throw new Error('Publish draft failed to return data');

        response.value = new BlogPost(response.value);

        return response;
    }

    /**
     * @param {BlogPostDTO} blogPostDTO 
     * @returns {Promise<({success: boolean, errors?: string[]|object[], value?: BlogPostSchedule})>}
     */
    async scheduleDraft(blogPostDTO) {
        const response = await this.#httpClient.put(this.#api.draft + '/schedule', blogPostDTO);

        if (!response.success)
            return response;

        if (!response.value.id)
            throw new Error('Schedule draft failed to return data');

        response.value = new BlogPostSchedule(response.value);

        return response;
    }

    /**
     * @param {number} id 
     * @returns {Promise<({success: boolean, errors?: string[]|object[]})>}
     */
    async unhideBlogPost(id) {
        const response = await this.#httpClient.patch(this.#api.post + `/${id}/unhide`);

        if (!response.success)
            return { success: false, errors: response.errors };

        return { success: true };
    }

    /**
     * @param {number} id 
     * @returns {Promise<({success: boolean, errors?: string[]|object[]})>}
     */
    async unpinBlogPost(id) {
        const response = await this.#httpClient.patch(this.#api.post + `/${id}/unpin`);

        if (!response.success)
            return { success: false, errors: response.errors };

        return { success: true };
    }

    /**
     * @param {BlogPostDTO} blogPostDTO 
     * @returns {Promise<({success: boolean, errors?: string[]|object[], value?: BlogPost})>}
     */
    async updateDraft(blogPostDTO) {
        const response = await this.#httpClient.put(this.#api.draft, blogPostDTO);

        if (!response.success)
            return response;

        if (!response.value.id)
            throw new Error('Update draft failed to return data');

        response.value = new BlogPost(response.value);

        return response;
    }

    /** 
     * @param {BlogPostDTO} blogPostDTO 
     * @returns {Promise<({success: boolean, errors?: string[]|object[], value?: BlogPost})>}
     */
    async updateBlogPost(blogPostDTO) {
        const response = await this.#httpClient.put(this.#api.post, blogPostDTO);

        if (!response.success)
            return response;

        if (!response.value.id)
            throw new Error('Update blog post failed to return data');

        response.value = new BlogPost(response.value);

        return response;
    }
}
const blogPostApiService = new BlogPostApiService();



class BlogPostService {
    #service = blogPostApiService;
    /** @type {Emitter<BlogPost>} */ #newBlogPost = new Emitter(null);

    constructor() {}

    get subscription() { return this.#newBlogPost; }

    /**
     * @param {BlogPostDTO} blogPostDTO 
     * @param {(value: { blogPost: BlogPost, schedule: BlogPostSchedule }) => void} next 
     * @param {(errors: object) => void} error
     * @returns {Promise<void>}
     */
    async createBlogPost(blogPostDTO, next, error) {
        const response = await this.#service.postBlogPost(blogPostDTO);

        if (!response.success)
            return error?.call(this, response.errors);

        if (response.value.blogPost)
            this.#newBlogPost.setValue(response.value.blogPost);

        next?.call(this, response.value);
    }

    /**
     * @param {number} id 
     * @param {(value: BlogPost) => void} next 
     * @param {(errors: string[]) => void} error
     * @returns {Promise<void>}
     */
    async deleteBlogPost(id, next, error) {
        const response = await this.#service.deleteBlogPost(id);

        if (!response.success)
            return error?.call(this, response.errors);

        next?.call(this, response.value);
    }

    /**
     * @param {number} id
     * @param {(value: BlogPost|undefined) => void} next 
     * @returns {Promise<void>}
     */
    async getBlogPost(id, next) {
        const post = await this.#service.getBlogPost(id);

        if (!post)
            throw new Error('Blog post not found');

        next?.call(this, post);
    }

    /**
     * @param {number} page 
     * @param {number} pageSize 
     * @param {(blogPosts: BlogPost[], pagination: Pagination) => void} next
     * @returns {Promise<void>}
     */
    async getBlogPosts(page, pageSize, next) {
        const { blogPosts, pagination } = await this.#service.getBlogPosts(page, pageSize);

        next?.call(this, blogPosts, pagination);
    }

    /**
     * @param {number} page 
     * @param {number} pageSize 
     * @param {{published?: number, visibility?: number}} statuses 
     * @param {(blogPosts: BlogPost[], pagination: Pagination) => void} next
     * @returns {Promise<void>}
     */
    async getBlogPostsAdminData(page, pageSize, statuses = {}, next = undefined) {
        const adminArgs = [];

        for (const status in statuses) {
            adminArgs.push(status);
            adminArgs.push(statuses[status]);
        }

        const { blogPosts, pagination } = await this.#service.getBlogPosts(page, pageSize, 'admin', ...adminArgs);

        next?.call(this, blogPosts, pagination);
    }

    /**
     * @param {number} id 
     * @param {() => void} next 
     * @param {(errors: string[]) => void} error 
     * @returns {Promise<void>}
     */
    async hideBlogPost(id, next, error) {
        const result = await this.#service.hideBlogPost(id);

        if (!result.success)
            error?.call(this, result.errors);

        next?.call(this);
    }

    /**
     * @param {number} id 
     * @param {() => void} next 
     * @param {(errors: string[]) => void} error 
     * @returns {Promise<void>}
     */
    async pinBlogPost(id, next, error) {
        const result = await this.#service.pinBlogPost(id);

        if (!result.success)
            error?.call(this, result.errors);

        next?.call(this);
    }

    /**
     * @param {number} id 
     * @param {() => void} next 
     * @param {(errors: string[]) => void} error 
     * @returns {Promise<void>}
     */
    async publishBlogPost(id, next, error) {
        const result = await this.#service.publishBlogPost(id);

        if (!result.success)
            error?.call(this, result.errors);

        next?.call(this);
    }

    /**
     * 
     * @param {BlogPostDTO} blogPostDTO 
     * @param {(value: BlogPost) => void} next 
     * @param {(errors: string[]|object[]) => void} error 
     * @returns {Promise<void>}
     */
    async publishDraft(blogPostDTO, next, error) {
        const response = await this.#service.publishDraft(blogPostDTO);

        if (!response.success)
            return error?.call(this, response.errors);

        next?.call(this, response.value);
    }

    /**
     * 
     * @param {BlogPostDTO} blogPostDTO 
     * @param {(value: BlogPostSchedule) => void} next 
     * @param {(errors: string[]|object[]) => void} error 
     * @returns {Promise<void>}
     */
    async scheduleDraft(blogPostDTO, next, error) {
        const response = await this.#service.scheduleDraft(blogPostDTO);

        if (!response.success)
            return error?.call(this, response.errors);

        next?.call(this, response.value);
    }

    /**
     * @param {number} id 
     * @param {() => void} next 
     * @param {(errors: string[]) => void} error 
     * @returns {Promise<void>}
     */
    async unhideBlogPost(id, next, error) {
        const result = await this.#service.unhideBlogPost(id);

        if (!result.success)
            error?.call(this, result.errors);

        next?.call(this);
    }

    /**
     * @param {number} id 
     * @param {() => void} next 
     * @param {(errors: string[]) => void} error 
     * @returns {Promise<void>}
     */
    async unpinBlogPost(id, next, error) {
        const result = await this.#service.unpinBlogPost(id);

        if (!result.success)
            error?.call(this, result.errors);

        next?.call(this);
    }

    /**
     * 
     * @param {BlogPostDTO} blogPostDTO 
     * @param {(value: BlogPost) => void} next 
     * @param {(errors: string[]|object[]) => void} error 
     * @returns {Promise<void>}
     */
    async updateBlogPost(blogPostDTO, next, error) {
        const response = await this.#service.updateBlogPost(blogPostDTO);

        if (!response.success)
            return error?.call(this, response.errors);

        next?.call(this, response.value);
    }

    /**
     * 
     * @param {BlogPostDTO} blogPostDTO 
     * @param {(value: BlogPost) => void} next 
     * @param {(errors: string[]|object[]) => void} error 
     * @returns {Promise<void>}
     */
    async saveDraft(blogPostDTO, next, error) {
        const response = blogPostDTO.id
            ? await this.#service.updateDraft(blogPostDTO)
            : await this.#service.postDraft(blogPostDTO);

        if (!response.success)
            return error?.call(this, response.errors);

        next?.call(this, response.value);
    }
}
const blogPostService = new BlogPostService();


/* IMPORT: /js/services/configuration.service.js */



/* IMPORT: /js/models/configuration.model.js */




/* IMPORT: /js/services/api/configuration-api.service.js */



/* IMPORT: /js/http-client.js */




/* IMPORT: /js/models/configuration.model.js */





class ConfigurationApiService {
    #httpClient;
    #api = 'configuration';

    constructor() {
        this.#httpClient = httpClient;
    }

    /**
     * @param {Configuration[]} configs 
     * @returns {Promise<({success: boolean, errors?: string[]|Object.<string, string|InputErrors>, value?: Configuration[]})>}
     */
    async createConfigurations(configs) {
        const response = await this.#httpClient.post(this.#api, configs);

        if (!response.success)
            return response;

        if (Array.isArray(response.value))
            response.value = response.value.map(config => new Configuration(config));

        return response;
    }

    /**
     * @param {Configuration[]} configs 
     * @returns {Promise<({success: boolean, errors?: string[]|Object.<string, string|InputErrors>, value?: Configuration[]})>}
     */
    async updateConfigurations(configs) {
        const response = await this.#httpClient.patch(this.#api, configs);

        if (!response.success)
            return response;

        if (Array.isArray(response.value))
            response.value = response.value.map(config => new Configuration(config));

        return response;
    }
}
const configurationApiService = new ConfigurationApiService();



class ConfigurationService {
    #service = configurationApiService;

    constructor() {}

    /** 
     * @param {Configuration} configuration
     * @param {(value: Configuration) => void} next
     * @param {(errors?: string[]|InputErrors) => void} error
     */
    async saveConfiguration(configuration, next, error) {
        const response = configuration.id === 0
            ? await this.#service.createConfigurations([configuration])
            : await this.#service.updateConfigurations([configuration]);

        let errors;

        if (!response.success) {
            if (Array.isArray(response.errors))
                return error?.call(this, response.errors);

            if (Object.hasOwn(response.errors, configuration.name))
                return error?.call(this, response.errors[configuration.name]);

            console.error('Unknown error in saveConfiguration', response.errors);
            return;
        }

        next?.call(this, response.value.at(0));
    }

    /** 
     * @param {Configuration[]} configurations
     * @param {(value: Configuration[]) => void} next
     * @param {(errors: Object.<string, string|InputErrors>) => void} error
     */
    async saveConfigurations(configurations, next, error) {
        const newConfigs = configurations.filter(config => config.id === 0);
        const oldConfigs = configurations.filter(config => config.id > 0);

        const promises = [];

        if (newConfigs.length)
            promises.push(this.#service.createConfigurations(newConfigs));

        if (oldConfigs.length)
            promises.push(this.#service.updateConfigurations(oldConfigs));

        Promise.all(promises).then(responses => {
            /** @type {Configuration[]} */
            const returnedConfigurations = [];
            /** @type {Object.<string, string|InputErrors>} */
            let returnedErrors = {};

            // TODO: Needs to take into account string, object->string, and object->inputError errors

            for (const response of responses) {
                if (response.value)
                    returnedConfigurations.push(...response.value);

                if (Array.isArray(response.errors)) {
                    // TODO: Notification
                    console.error(...response.errors);
                    continue;
                }

                if (typeof response.errors === 'object')
                    returnedErrors = { ...returnedErrors, ...response.errors };
            }

            if (returnedConfigurations.length)
                next?.call(this, returnedConfigurations);

            if (Object.keys(returnedErrors).length)
                error?.call(this, returnedErrors);
            },
            reason => {
                console.error(reason);
            });
    }
}

const configurationService = new ConfigurationService();


/* IMPORT: /js/services/form-validation.service.js */



class FormValidationService {
    validateField(field, errorContainer = null) {
        const validityState = field.validity;

        if (validityState.valid)
            return true;

        if (!errorContainer)
            return false;

        errorContainer.innerHTML = '';

        if (validityState.valueMissing)
            return !!this.#addErrorMessage(errorContainer, field.dataset.errorValueMissing ?? null);
        
        if (validityState.tooShort)
            this.#addErrorMessage(errorContainer, field.dataset.errorTooShort ?? null);
        else if (validityState.tooLong)
            this.#addErrorMessage(errorContainer, field.dataset.errorTooLong ?? null);

        if (validityState.patternMismatch)
            return !!this.#addErrorMessage(errorContainer, field.dataset.errorPatternMismatch ?? null);

        return false;
    }

    #addErrorMessage(container, message) {
        const newError = document.createElement('div');
        newError.classList.add('error');
        newError.innerHTML = message;
        container.appendChild(newError);
    }
}
const formValidationService = new FormValidationService();


/* IMPORT: /js/services/image-gallery.service.js */



/* IMPORT: /js/utilities/emitter.js */




/* IMPORT: /js/models/image-gallery/gallery.model.js */




/* IMPORT: /js/models/image-gallery/gallery.dto.model.js */




/* IMPORT: /js/models/image-gallery/gallery-images.dto.model.js */




/* IMPORT: /js/models/image-gallery/image.model.js */




/* IMPORT: /js/models/image-gallery/image.dto.model.js */




/* IMPORT: /js/services/api/image-gallery-api.service.js */



/* IMPORT: /js/http-client.js */




/* IMPORT: /js/models/image-gallery/gallery.model.js */




/* IMPORT: /js/models/image-gallery/gallery-images.dto.model.js */




/* IMPORT: /js/models/image-gallery/image.model.js */




/* IMPORT: /js/models/image-gallery/image.dto.model.js */




/* IMPORT: /js/models/image-gallery/gallery.dto.model.js */





class ImageGalleryApiService {
    #httpClient;

    constructor() {
        this.#httpClient = httpClient;
    }

    /**
     * @param {number} id 
     * @returns {Promise<([number, Date]|false)>}
     */
    async deleteGallery(id) {
        const response = await this.#httpClient.delete('galleries', id);

        if (!response.success)
            return false;

        if (!response.value)
            throw new Error('Delete failed to return gallery data');

        return [
            Number(response.value.id),
            new Date(response.value.modifiedOn.date + response.value.modifiedOn.timezone)
        ];
    }

    /**
     * @param {number} id 
     * @returns {Promise<([number, Date]|false)>}
     */
    async deleteImage(id) {
        const response = await this.#httpClient.delete('images', id);

        if (!response.success)
            return false;

        if (!response.value)
            throw new Error('Delete failed to return image data');

        return [
            Number(response.value.id),
            new Date(response.value.modifiedOn.date + response.value.modifiedOn.timezone)
        ];
    }

    /**
     * @returns {Promise<(Gallery[]|false)}
     */
    async getGalleries() {
        const response = await this.#httpClient.get('galleries');

        if (!response.success)
            return false;

        if (!response.value)
            return [];

        const galleries = [];
        for (const key in response.value) {
            const gallery = response.value[key];
            galleries.push(new Gallery(gallery));
        }

        return galleries;
    }

    /**
     * @returns {Promise<(Image[]|false)>}
     */
    async getImages() {
        const response = await this.#httpClient.get('images');

        if (!response.success)
            return false;

        if (!response.value)
            return [];

        const images = [];
        for (const key in response.value) {
            const image = response.value[key];
            images.push(new Image(image));
        }

        return images;
    }

    /**
     * @param {GalleryImagesDTO} galleryImagesDTO 
     * @returns {Promise<([Gallery, GalleryImagesDTO, Date]|false)>}
     */
    async patchGallery(galleryImagesDTO ) {
        const response = await this.#httpClient.patch('galleries', galleryImagesDTO);

        if (!response.success)
            return false;

        if (!response.value.gallery)
            throw new Error('Update failed to return gallery data');

        if (!response.value.modifiedOn)
            throw new Error('Update failed to return table modified data');

        return [
            new Gallery(response.value.gallery),
            new GalleryImagesDTO(response.value.removed),
            new Date(response.value.modifiedOn.date + response.value.modifiedOn.timezone)
        ];
    }

    /**
     * @param {ImageDTO} imageDTO 
     * @returns {Promise<([Image, Date]|false)>}
     */
    async patchImage(imageDTO) {
        const response = await this.#httpClient.patch('images', imageDTO);

        if (!response.success)
            return false; // TODO: A notification system should inform the user on failure in these cases

        if (!response.value.image)
            throw new Error('Update failed to return image data');

        if (!response.value.modifiedOn)
            throw new Error('Update failed to return image table modified date');

        return [
            new Image(response.value.image),
            new Date(response.value.modifiedOn.date + response.value.modifiedOn.timezone)
        ];
    }

    /**
     * @param {GalleryDTO} galleryDTO
     * @returns {Promise<([Gallery, Date]|false)>}
     */
    async postGallery(galleryDTO) {
        const response = await this.#httpClient.post('galleries', galleryDTO);

        if (!response.success)
            return false;

        if (!response.value.gallery)
            throw new Error('Create failed to return gallery data');

        if (!response.value.modifiedOn)
            throw new Error('Create failed to return gallery table modified date');

        return [
            new Gallery(response.value.gallery),
            new Date(response.value.modifiedOn.date + response.value.modifiedOn.timezone)
        ];
    }

    /**
     * @param {Object} data 
     * @returns {Promise<([Image, Date]|false)>}
     */
    async postImage(data) {
        const response = await this.#httpClient.post('images', data);

        if (!response.success)
            return false; // TODO: Notification

        if (!response.value.image)
            throw new Error('Create failed to return image data');

        if (!response.value.modifiedOn)
            throw new Error('Create failed to return table modified date');

        return [
            new Image(response.value.image),
            new Date(response.value.modifiedOn.date + response.value.modifiedOn.timezone)
        ];
    }

    /**
     * @param {GalleryDTO} galleryDTO
     * @returns {Promise<([Gallery, Date]|false)>}
     */
    async putGallery(galleryDTO) {
        const response = await this.#httpClient.put('galleries', galleryDTO);

        if (!response.success)
            return false;

        if (!response.value.gallery)
            throw new Error('Create failed to return gallery data');

        if (!response.value.modifiedOn)
            throw new Error('Create failed to return table modified date');

        return [
            new Gallery(response.value.gallery),
            new Date(response.value.modifiedOn.date + response.value.modifiedOn.timezone)
        ];
    }
}
const imageGalleryApiService = new ImageGalleryApiService();


/* IMPORT: /js/services/api/table-modified-api.service.js */



/* IMPORT: /js/http-client.js */





class TableModifiedApiService {
    #httpClient;

    constructor() {
        this.#httpClient = httpClient;
    }

    /**
     * @param {String} table 
     * @returns {Promise<(Date|false)>}
     */
    async #getModifiedDate(table) {
        const response = await this.#httpClient.get('modified', table);

        if (!response.success)
            return false;

        if (response.value)
            response.value = new Date(response.value.date + response.value.timezone);

        return response.value;
    }

    async getGalleryDate() {
        return await this.#getModifiedDate('gallery');
    }

    async getGalleryImageDate() {
        return await this.#getModifiedDate('gallery_image');
    }

    async getImageDate() {
        return await this.#getModifiedDate('image');
    }
}
const tableModifiedApiService = new TableModifiedApiService();



class ImageGalleryService {
    #initialized = false;
    #galleryImageModified = new Date(0);
    #galleryModified = new Date(0);
    #imageModified = new Date(0);
    #galleries = new Emitter([]);
    #images = new Emitter([]);

    constructor() {
        this.#fetchImageData().then(() => {
            this.#initialized = true;
        });
    }

    /** @returns {Date} */
    get galleryImageModified() { return new Date(this.#galleryImageModified); }
    /** @returns {Date} */
    get galleryModified() { return new Date(this.#galleryModified); }
    /** @returns {Date} */
    get imageModified() { return new Date(this.#imageModified); }
    /** @returns {Emitter} */
    get galleries() { return this.#galleries; }
    /** @returns {Emitter} */
    get images() { return this.#images; }

    async #fetchImageData() {
        const galleryImageModified = await tableModifiedApiService.getGalleryImageDate();
        const galleryModified = await tableModifiedApiService.getGalleryDate();
        const imageModified = await tableModifiedApiService.getImageDate();

        let images;
        let galleries;

        if (imageModified > this.#imageModified || galleryImageModified > this.#galleryImageModified) {
            this.#imageModified = imageModified;
            images = await imageGalleryApiService.getImages();
        }

        if (galleryModified > this.#galleryModified || galleryImageModified > this.#galleryImageModified) {
            this.#galleryModified = galleryModified;
            galleries = await imageGalleryApiService.getGalleries();
        }

        if (images)
            this.#images.setValue(images);

        if (galleries)
            this.#galleries.setValue(galleries);
    }
    
    /** 
     * @param {GalleryDTO} galleryDTO
     * @returns {Promise<boolean>}
     */
    async createGallery(galleryDTO) {
        const result = await imageGalleryApiService.postGallery(galleryDTO);

        if (!result)
            throw new Error('No result received from createGallery');

        const [ gallery, modifiedOn ] = result;

        this.#galleryModified = modifiedOn;
        const galleries = [...this.#galleries.getValue(), gallery];
        this.#galleries.setValue(galleries);

        return true;
    }

    /**
     * @param {Object} data 
     * @returns {Promise<boolean>}
     */
    async createImage(data) {
        const result = await imageGalleryApiService.postImage(data);

        if (!result)
            throw new Error('No result received from createImage');

        const [ image, modifiedOn ] = result;

        this.#imageModified = modifiedOn;
        const images = [...this.#images.getValue(), image];
        this.#images.setValue(images);

        return true;
    }

    /**
     * @param {Number} id 
     * @returns {Promise<boolean>}
     */
    async deleteGallery(id) {
        const result = await imageGalleryApiService.deleteGallery(id);

        if (!result)
            throw new Error('No result received in deleteGallery');

        const [ deletedId, modifiedOn ] = result;

        this.#galleryModified = modifiedOn;

        if (deletedId !== id)
            throw new Error('Id in deleteGallery request and response do not match');

        const galleries = this.#galleries.getValue().filter(g => g.id !== deletedId);
        this.#galleries.setValue(galleries);

        return true;
    }

    /**
     * @param {Number} id 
     * @returns {Promise<boolean>}
     */
    async deleteImage(id) {
        const result = await imageGalleryApiService.deleteImage(id);

        if (!result)
            throw new Error('No result received in deleteImage');

        const [ deletedId, modifiedOn ] = result;

        this.#imageModified = modifiedOn;

        if (deletedId !== id)
            throw new Error('Id in deleteImage request and response do not match');

        const images = this.#images.getValue().filter(i => i.id !== deletedId);
        this.#images.setValue(images);

        return true;
    }

    /**
     * @param {number} id 
     * @param {(value: Gallery) => void} next 
     */
    getGallery(id, next) {
        if (this.#initialized) {
            next.call(this, this.#galleries.getValue().find(g => g.id === id));
            return;
        }

        this.#galleries.first({
            next: value => next.call(this, value.find(g => g.id === id))
        });
    }

    /**
     * @param {number} id 
     * @returns {Image}
     */
    getImage(id) {
        return this.#images.getValue().find(i => i.id === id);
    }

    /**
     * @param {number} id 
     * @param {(value: Image) => void} next 
     */
    getImageCallback(id, next) {
        if (this.#initialized) {
            next.call(this, this.#images.getValue().find(i => i.id === id));
            return;
        }

        this.#images.first({
            next: value => next.call(this, value.find(i => i.id === id))
        });
    }

    /** @param {(value: Image[]) => void} next */
    getImages(next) {
        if (this.#initialized) {
            next.call(this, this.#images.getValue());
            return;
        }
        
        this.#images.first({
            next: value => next.call(this, value)
        });
    }
    
    /** 
     * @param {GalleryDTO} galleryDTO
     * @returns {Promise<boolean>}
     */
    async updateGallery(galleryDTO) {
        const result = await imageGalleryApiService.putGallery(galleryDTO);

        if (!result)
            throw new Error('No result received in updateGallery');

        const [ gallery, modifiedOn ] = result;

        this.#galleryModified = modifiedOn;

        const index = this.#galleries.getValue().findIndex(g => g.id === gallery.id);
        this.#galleries.setValue(gallery, index);

        return true;
    }

    /**
     * @param {number} galleryId 
     * @param {number[]} imageIds 
     * @returns {Promise<boolean>}
     */
    async updateGalleryImages(galleryId, imageIds) {
        if (Number.isInteger(galleryId) === false || galleryId < 1)
            throw new Error('Gallery ID is not a valid integer');

        imageIds.forEach((imageId, index) => {
            if (Number.isInteger(imageId) === false || imageId < 1)
                throw new Error(`Image ID at index ${index} is not a valid integer`);
        });

        const galleryImagesDTO = new GalleryImagesDTO({galleryId, imageIds});

        const result = await imageGalleryApiService.patchGallery(galleryImagesDTO);

        if (!result)
            throw new Error('No result received in updateGalleryImages');

        const [ gallery, removed, modifiedOn ] = result;

        this.#galleryImageModified = modifiedOn;

        const index = this.#galleries.getValue().findIndex(g => g.id === gallery.id);
        this.#galleries.setValue(gallery, index);

        /** @type Image[] */
        const images = [...this.#images.getValue()];
        for (const image of images) {
            if (removed.imageIds.find(iId => iId === image.id))
                image.galleryIds = image.galleryIds.filter(gId => gId !== gallery.id);

            if (gallery.imageIds.find(iId => iId === image.id) && image.galleryIds.every(gId => gId !== gallery.id))
                image.galleryIds.push(gallery.id);
        }
        this.#images.setValue(images);

        return true;
    }

    /**
     * @param {ImageDTO} imageDTO 
     * @returns {Promise<boolean>}
     */
    async updateImage(imageDTO) {
        const result = await imageGalleryApiService.patchImage(imageDTO);

        if (!result)
            throw new Error('No result received in updateImage');

        const [ image, modifiedOn ] = result;
        
        this.#imageModified = modifiedOn;

        const index = this.#images.getValue().findIndex(i => i.id === image.id);
        this.#images.setValue(image, index);

        return true;
    }
}
const imageGalleryService = new ImageGalleryService();


/* IMPORT: /js/services/session.service.js */



/* IMPORT: /js/utilities/emitter.js */




/* IMPORT: /js/models/user/user.model.js */




/* IMPORT: /js/services/api/session-api.service.js */



/* IMPORT: ../../http-client.js */




/* IMPORT: ../../models/user/user.model.js */




/* IMPORT: ../../models/user/user-login-request.model.js */




/* IMPORT: ../../models/user/user-login-response.model.js */





class SessionApiService {
    #httpClient;

    constructor() {
        this.#httpClient = httpClient;
    }

    async getStatus() {
        const response = await this.#httpClient.get('session/status');

        if (!response.success)
            return false;

        return response.value;
    }

    /** @returns {Promise<{success: boolean, value: User}>} */
    async getUser() {
        const response = await this.#httpClient.get('session/user');

        if (!response.success)
            return response;

        if (response.value)
            response.value = new User(response.value);

        return response;
    }

    async login(formData) {
        const response = await this.#httpClient.post('session/login', new UserLoginRequest(formData));

        if (!response.success)
            return response;

        response.value = new UserLoginResponse(response.value);

        return response;
    }

    async logout() {
        const response = await this.#httpClient.post('session/logout');

        return response;
    }

}
const sessionApiService = new SessionApiService();


/* IMPORT: /js/constants/meta-constants.js */




/* IMPORT: /js/enums/user-role.enum.js */




/* IMPORT: /js/enums/user-permission.enum.js */





class SessionService {
    #sessionApiService;
    /** @type {Map<number, number[]>} */ #userRolePermissions = new Map();

    /** @type {Emitter<boolean>} */ isLoggedIn = new Emitter(undefined);
    /** @type {Emitter<User>} */ user = new Emitter(undefined);

    constructor() {
        this.#sessionApiService = sessionApiService;

        this.#userRolePermissions.set(UserRole.Administrator, [
            UserPermission.Configuration, UserPermission.Publishing, UserPermission.Editing, UserPermission.Deleting
        ]);
        this.#userRolePermissions.set(UserRole.Contributor, [
            UserPermission.Publishing, UserPermission.Editing, UserPermission.Deleting
        ]);

        this.isLoggedIn.subscribe({
            next: value => {
                if (value === true)
                    this.#fetchUser();
                else
                    this.user.setValue(null);
            }
        });

        this.#sessionApiService.getStatus().then(status => {
            this.isLoggedIn.setValue(status);
        });
    }

    /**
     * @param {...number} permissionRequirements 
     * @returns {Promise<boolean>}
     */
    async hasPermissions(...permissionRequirements) {
        const user = this.user.getValue() ?? await this.#fetchUser();

        if (!user)
            return false;
        
        const userPermissions = this.#userRolePermissions.get(user.role);

        if (!userPermissions)
            throw new Error('No permissions defined for user role');

        return permissionRequirements.every(
            requirement => userPermissions.includes(requirement)
        );
    }

    async login(formData) {
        const response = await this.#sessionApiService.login(formData);

        if (!response.success)
            return response;
        
        if (response.value.token)
            this.#setCookies(response.value);

        this.isLoggedIn.setValue(true);

        return response;
    }

    async logout() {
        const response = await this.#sessionApiService.logout();

        if (response.success) {
            this.#setCookies({});

            this.isLoggedIn.setValue(false);
        }

        return response; // TODO: Error handling
    }

    #setCookies({ userId = '', token = '', validator = '', expiresOn = new Date(0) }) {
        const expires = expiresOn.toUTCString();
        document.cookie = `${cookieUserKey}=${userId}; expires=${expires}; sameSite=strict; secure;`;
        document.cookie = `${cookieTokenKey}=${token}; expires=${expires}; sameSite=strict; secure;`;
        document.cookie = `${cookieValidatorKey}=${validator}; expires=${expires}; sameSite=strict; secure;`;
    }

    /** @returns {Promise<User>} */
    async #fetchUser() {
        const response = await this.#sessionApiService.getUser();

        if (!response.success || !response.value)
            return null;

        this.user.setValue(response.value);

        return response.value;
    }
}
const sessionService = new SessionService();


/* IMPORT: /js/services/undo-management.service.js */



/* IMPORT: ../models/selection-data.model.js */




/* IMPORT: ../models/undo-data.model.js */





class UndoManagementService {
    /** @type {Map<HTMLElement, UndoData[]>} */
    #undoHistories = new Map();
    /** @type {Map<HTMLElement, UndoData[]>} */
    #redoHistories = new Map();
    /** @type {String} */
    #savedInnerHTML;
    /** @type {SelectionData} */
    #savedSelectionData;

    /**
     * Add an undo restore point and clear redo restore points
     * 
     * @param {HTMLElement} container The root element of the editable content
     * @param {Boolean} useSaved Whether to use the data saved with the saveData function
     */
    add(container, useSaved = false) {
        this.#undoHistories[container] ??= [];
        this.#redoHistories[container] = [];
        this.#addTo(this.#undoHistories[container], container, useSaved);
    }

    /**
     * Clear restore points for chosen container
     * @param {HTMLElement} container The root elemment of the editable content
     */
    clear(container) {
        this.#undoHistories[container] = [];
        this.#redoHistories[container] = [];
        this.#savedInnerHTML = '';
        this.#savedSelectionData = null;
    }

    /**
     * Undo the latest change
     * 
     * @param {HTMLElement} container The root element of the editable content
     */
    undo(container) {
        this.#redoHistories[container] ??= [];
        this.#restore(
            this.#undoHistories[container],
            this.#redoHistories[container],
            container
        );
    }


    /**
     * Redo the latest undo, if still available
     * 
     * @param {HTMLElement} container The root element of the editable content
     */
    redo(container) {
        this.#undoHistories[container] ??= [];
        this.#restore(
            this.#redoHistories[container],
            this.#undoHistories[container],
            container
        );
    }

    /**
     * Save a preliminary undo restore point, for use with add(..useSaved = true)
     * 
     * @param {HTMLElement} container 
     * @param {SelectionData} selectionData 
     */
    saveData(container, selectionData) {
        this.#savedInnerHTML = container.innerHTML;
        this.#savedSelectionData = selectionData;
    }

    /**
     * Add a restore point to a provided list
     * 
     * @param {UndoData[]} list 
     * @param {HTMLElement} container 
     * @param {Boolean} useSaved 
     */
    #addTo(list, container, useSaved) {
        const innerHTML = useSaved
            ? this.#savedInnerHTML
            : container.innerHTML;
        const selectionData = useSaved
            ? this.#savedSelectionData
            : new SelectionData(window.getSelection());
        const node = selectionData.isCollapsed
            ? selectionData.startNode
            : selectionData.endNode;
        const offset = selectionData.isCollapsed
            ? selectionData.startOffset
            : selectionData.endOffset;
        const route = this.#getRoute(container, node);
        
        const undo = new UndoData({innerHTML, route, offset});

        if (list.length > 29)
            list.shift();

        list.push(undo);
    }

    /**
     * Generates and returns instructions for how to navigate from the start node
     * to its target descendant
     * 
     * @param {HTMLElement} start 
     * @param {Node} target 
     * @param {Number[]} route 
     * @returns {Number[]}
     */
    #getRoute(start, target, route = []) {
        let num = 0;

        for (const child of start.childNodes) {
            if (child === target) {
                route.push(num);
                return route;
            }

            if (child.contains(target)) {
                route.push(num);
                return this.#getRoute(child, target, route);
            }

            num++;
        }

        route.push(0);
        return route;
    }

    /**
     * Consume a restore point from one list after adding one to another
     * 
     * @param {UndoData[]} sourceList 
     * @param {UndoData[]} targetList 
     * @param {HTMLElement} container 
     */
    #restore(sourceList, targetList, container) {
        if (!sourceList?.length)
            return;

        this.#addTo(targetList, container, false);

        const undo = sourceList.pop();
        container.innerHTML = undo.innerHTML;

        const node = this.#traceRoute(container, undo.route);
        window.getSelection().setPosition(node, undo.offset);
    }

    /**
     * Uses the route data to navigate to and return a target node
     * 
     * @param {HTMLElement} start 
     * @param {Number[]} route 
     * @returns {Node}
     */
    #traceRoute(start, route) {
        const target = route.shift();

        if (target === undefined || target < 0)
            throw new Error('Invalid route');

        const node = Array.from(start.childNodes)[target];

        if (route.length === 0)
            return node;

        return this.#traceRoute(node, route);
    }

}
const undoManagementService = new UndoManagementService();


/* IMPORT: /js/services/api/blog-post-api.service.js */




/* IMPORT: /js/services/api/configuration-api.service.js */




/* IMPORT: /js/services/api/image-gallery-api.service.js */




/* IMPORT: /js/services/api/session-api.service.js */




/* IMPORT: /js/services/api/table-modified-api.service.js */




/* IMPORT: /js/services/api/user-api.service.js */



/* IMPORT: ../../http-client.js */




/* IMPORT: ../../models/user/user.model.js */





class UserApiService {
    #httpClient;

    constructor() {
        this.#httpClient = httpClient;
    }
}
const userApiService = new UserApiService();

/* Custom elements */


/* IMPORT: /js/custom-elements/content-editor/content-container-element.js */




/* IMPORT: /js/custom-elements/content-editor/content-divider-element.js */



/* IMPORT: /js/utilities/emitter.js */



class ContentDividerElement extends HTMLElement {
    /** @type {ShadowRoot} */ #shadowRoot;

    #middle;

    constructor() {
        super();
        this.#middle = document.createElement('span');
        this.#middle.append(document.createElement('hr'));
    }

    connectedCallback() {
        if (this.#shadowRoot)
            return;

        this.#shadowRoot = this.attachShadow({ mode: 'closed' });

        const container = document.createElement('div');

        const first = document.createElement('span');
        first.append(document.createElement('hr'));

        const last = document.createElement('span');
        last.append(document.createElement('hr'));

        container.append(first, this.#middle, last);
        this.#shadowRoot.append(container);
        
        const css = new CSSStyleSheet();
        css.replaceSync(`
            :host {
                -webkit-user-select: none;
                -ms-user-select: none;
                user-select: none;
            }

            div {
                display: block flex;
                flex-direction: row;
                gap: 1em;
                margin-inline: 1em;

                & > :has(hr) {
                    flex-grow: 1;
                }
            }

            hr {
                border-width: var(--size-xs);
                border-radius: var(--size-xxs);
                border-style: double;
                border-color: var(--clr-primary-dark) var(--clr-primary-dark) var(--clr-primary);
            }
        `);
        this.#shadowRoot.adoptedStyleSheets.push(css);
    }

    disconnectedCallback() {}

    /** @param {string} text  */
    setText(text) {
        if (text?.length) {
            this.#middle.textContent = text;
            return;
        }

        this.#middle.replaceChildren(document.createElement('hr'));
    }
}

customElements.define('content-divider', ContentDividerElement);


/* IMPORT: ./custom-elements/content-editor/content-input-element.js */



/* IMPORT: /js/framework/custom-elements/content-editable.js */



class ContentInputElement extends ContentEditable {
    constructor() {
        super(['div'], null, false);
        super._addCSS(`
            div {
                border-radius: var(--size-xs);
                padding: var(--size-xs) calc(var(--size-xs) * 2);
                background-color: var(--clr-light);
                color: var(--clr-dark);
            }

            &[class~="error" i] {
                background-color: var(--clr-warn-light);
                border: 2px solid var(--clr-warn);
            }
        `)
    }

    connectedCallback() {}

    disconnectedCallback() {}

    /** @param {'span'} localName */
    setType(localName) { super.setType(localName); }
}

customElements.define('content-input', ContentInputElement);


/* IMPORT: /js/custom-elements/content-editor/content-link-element.js */




/* IMPORT: /js/custom-elements/content-editor/content-list-element.js */



/* IMPORT: /js/framework/custom-elements/content-editable.js */



class ContentListElement extends ContentEditable {
    constructor() { super(['ul', 'ol'], 'li'); }

    connectedCallback() { super.connectedCallback(); }

    disconnectedCallback() { super.disconnectedCallback(); }

    /** @param {'ul'|'ol'|'menu'} localName  */
    setType(localName) { super.setType(localName); }
}

customElements.define('content-list', ContentListElement);


/* IMPORT: /js/custom-elements/content-editor/content-table-element.js */



/* IMPORT: /js/components/modal-popup-component.js */




/* IMPORT: /js/utilities/emitter.js */




/* IMPORT: /js/utilities/svg.utility.js */



class ContentTableElement extends HTMLElement {
    #shadowRoot;
    #toolbar;

    #content;
    /** @type {HTMLTableElement} */ #table;
    /** @type {HTMLTableCaptionElement} */ #caption;
    /** @type {HTMLTableColElement} */ #colgroup;
    /** @type {HTMLTableSectionElement} */ #head;
    /** @type {HTMLTableSectionElement} */ #body;
    /** @type {HTMLTableSectionElement} */ #foot;

    /** @type {HTMLElement} */ #activeElement;

    #btnCaption;
    #btnHead;
    #btnFoot;

    #rowCount = new Emitter(0);
    #columnCount = new Emitter(0);

    constructor() {
        super();
        this.#shadowRoot = this.attachShadow({ mode: 'closed' });
        this.#content = document.createElement('div');
        this.#toolbar = document.createElement('table-toolbar');

        this.#setupToolbar();

        this.#content.addEventListener('mouseover', event => {
            /** @type {HTMLElement} */
            const target = event.target;
            const { clientX: mouseX, clientY: mouseY } = event;

            const cols = [...this.#colgroup.children];

            if (!(target instanceof HTMLTableCellElement) || target.localName !== 'th' || target.scope !== 'col') {
                cols.forEach(c => c.classList.remove('hover'));
                return;
            }

            const hoverCol = cols.find(c => {
                const rect = c.getBoundingClientRect();
                
                if (mouseX < rect.left || mouseX > rect.right)
                    return false;

                if (mouseY < rect.top || mouseY > rect.bottom)
                    return false;

                return true;
            });

            if (!hoverCol || hoverCol.classList.contains('hover'))
                return;

            cols.forEach(c => c.classList.remove('hover'));
            hoverCol.classList.add('hover');
        });

        this.#content.addEventListener('mouseout', () =>
            this.#content.querySelectorAll('col').forEach(c => c.classList.remove('hover'))
        );

        const css = new CSSStyleSheet();
        css.replaceSync(`
            :focus-visible,
            :-moz-focusring {
                outline: var(--_focus-width) var(--_focus-style) var(--_focus-color);
            }

            [hidden]:where(:not([hidden="until-found"])) {
                display: none !important;
            }

            table {
                border-collapse: collapse;
            }

            caption {
                margin-bottom: var(--size-xs);
            }

            thead, tbody, tfoot {
                border: var(--size-xs) solid var(--clr-dark);
            }

            caption, td, th {
                border: 1px solid black;
                padding: var(--size-s);
                cursor: text;

                &:empty::after {
                    opacity: 0.5;
                    pointer-events: none;
                }
            }

            caption:empty::after { content: 'Caption'; }
            th:empty::after { content: 'Header'; }
            td:empty::after { content: 'Data cell'; }
            thead th:empty::after { content: 'Head header'; }
            thead td:empty::after { content: 'Head data'; }
            tfoot th:empty::after { content: 'Foot header'; }
            tfoot td:empty::after { content: 'Foot data'; }

            tr:has(> th[scope="row"]:hover) > *,
            .hover {
                background-color: var(--clr-accent);
            }

            table-toolbar {
                margin-block: var(--size-s);

            }

            table-toolbar,
            toolbar-group {
                display: block flex;
                flex-direction: row;
                gap: var(--size-s);
                padding: var(--size-xs);
                transition: padding 0.25s;
            }

            toolbar-group > toolbar-group {
                padding: 0;
            }

            .drawer {
                border-radius: var(--size-xs);
                background-color: var(--clr-primary-50);
                padding-inline: var(--size-xs);
            }

            button {
                display: inline flex;
                flex-direction: row;
                justify-content: center;
                align-items: center;
                cursor: pointer;

                &.active {
                    background-color: var(--clr-primary-dark);
                    color: var(--clr-light);
                }

                &[disabled] {
                    cursor: auto;
                }
            }

            .save {
                background-color: var(--clr-safe-dark);
                color: var(--clr-light);
            }
        `);
        this.#shadowRoot.adoptedStyleSheets.push(css);
        this.#shadowRoot.append(this.#toolbar);
        this.#shadowRoot.append(this.#content);
    }

    connectedCallback() { }

    disconnectedCallback() { }

    /**
     * 
     * @param {string} captionText 
     * @param {number} columnCount 
     * @param {number} rowCount 
     * @param {boolean} useHead 
     * @param {boolean} useFoot 
     */
    createTable(captionText, columnCount, rowCount, useHead, useFoot) {
        if (!columnCount || !rowCount)
            return console.error("Can't create a table without columns and rows");

        this.#rowCount.setValue(rowCount);
        this.#columnCount.setValue(columnCount);

        const table = document.createElement('table');
        this.#table = table;

        if (captionText)
            this.#addCaption(true, captionText);
        else {
            this.#caption = null;
            this.#btnCaption.classList.remove('active');
        }

        const colgroup = document.createElement('colgroup');
        this.#colgroup = colgroup;
        for (let i = 0; i < columnCount; i++) {
            const col = document.createElement('col');
            colgroup.append(col);
        }
        table.append(colgroup);

        const body = document.createElement('tbody');
        this.#body = body;
        for (let r = 0; r < rowCount; r++) {
            const row = document.createElement('tr');
            for (let c = 0; c < columnCount; c++) {
                const cell = document.createElement('td');
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
            body.append(row);
        }
        table.append(body);


        if (useHead)
            this.#addHead(true);
        else {
            this.#head = null;
            this.#btnHead.classList.remove('active');
        }

        if (useFoot)
            this.#addFoot(true);
        else {
            this.#foot = null;
            this.#btnFoot.classList.remove('active');
        }

        this.#content.replaceChildren(table);
        table.querySelector('td, th, caption').focus();
    }

    #addCaption(forceNew = false, captionText = '') {
        this.#btnCaption.classList.add('active');

        if (!forceNew && this.#caption) {
            this.#table.prepend(this.#caption);
            return;
        }

        const caption = document.createElement('caption');
        this.#caption = caption;
        caption.contentEditable = 'plaintext-only';
        caption.textContent = captionText;
        this.#table.prepend(caption);
    }

    #addHead(forceNew = false) {
        this.#btnHead.classList.add('active');

        if (!forceNew && this.#head) {
            this.#body.before(this.#head);
            return;
        }

        const head = document.createElement('thead');
        this.#head = head;

        const columnCount = this.#columnCount.getValue();
        const row = document.createElement('tr');
        for (let i = 0; i < columnCount; i++) {
            const cell = document.createElement('th');
            cell.scope = 'col';
            cell.contentEditable = 'plaintext-only';
            row.append(cell);
        }
        head.append(row);
        this.#body.before(head);
    }

    #addFoot(forceNew = false) {
        this.#btnFoot.classList.add('active');

        if (!forceNew && this.#foot) {
            this.#body.after(this.#foot);
            return;
        }

        const foot = document.createElement('tfoot');
        this.#foot = foot;

        const columnCount = this.#columnCount.getValue();
        const row = document.createElement('tr');
        for (let i = 0; i < columnCount; i++) {
            const cell = document.createElement('td');
            cell.contentEditable = 'plaintext-only';
            row.append(cell);
        }
        foot.append(row);
        this.#body.after(foot);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #addColumns(count, newTotal) {
        const colgroup = this.#colgroup;
        const rows = this.#table.querySelectorAll('tr');

        if (colgroup)
            for (let i = 0; i < count; i++)
                colgroup.append(document.createElement('col'));

        for (const row of rows) {
            for (let i = 0; i < count; i++) {
                const cell = document.createElement('td');
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
        }

        this.#columnCount.setValue(newTotal);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #addRows(count, newTotal) {
        const body = this.#body;
        const columnCount = this.#columnCount.getValue();

        for (let r = 0; r < count; r++) {
            const row = document.createElement('tr');
            for (let c = 0; c < columnCount; c++) {
                const cell = document.createElement('td');
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
            body.append(row);
        }

        this.#rowCount.setValue(newTotal);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #removeColumns(count, newTotal) {
        const colgroup = this.#colgroup;
        const rows = this.#table.querySelectorAll('tr');
        
        if (colgroup){
            let removedCount = 0;
            while (removedCount < count) {
                /** @type {HTMLTableColElement} */
                const col = colgroup.lastElementChild;
                
                const diff = count - (removedCount + col.span);
                if (diff < 0) {
                    col.span = col.span + diff;
                    break;
                }

                col.remove();
                removedCount++;
            }
        }

        /** @type {{rows: number, columns: number}[]} */
        let spans = [];
        for (const row of rows) {
            let removedCount = 0 + spans.map(s => s.columns).reduce((acc, cur) => acc + cur, 0);
            spans = spans.filter(s => {
                s.rows--;
                return s.rows > 0;
            });
            while (removedCount < count) {
                /** @type {HTMLTableCellElement} */
                const cell = row.lastElementChild;

                const remaining = count - removedCount;
                const { colSpan, rowSpan } = cell;
                const diff = remaining - colSpan;

                if (rowSpan > 1) {
                    spans.push({rows: rowSpan - 1, columns: colSpan + diff});
                }

                if  (diff < 0) {
                    cell.colSpan = colSpan - remaining;
                    break;
                }

                cell.remove();
                removedCount += colSpan;
            }
        }

        this.#columnCount.setValue(newTotal);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #removeRows(count, newTotal) {
        const body = this.#body;

        for (let i = 0; i < count; i++)
            body.lastElementChild.remove();

        const rows = [...body.children].reverse();
        for (let i = 0; i < rows.length; i++) {
            [...rows[i].children].filter(/** @param {HTMLTableCellElement} cell */
                    cell => cell.rowSpan > i+1
                ).forEach(/** @param {HTMLTableCellElement} cell */
                    cell => cell.rowSpan = i+1
                );
        }

        this.#rowCount.setValue(newTotal);
    }

    #setupToolbar() {
        const toolbar = this.#toolbar;
        const cell = document.createElement('toolbar-group');
        const cellContents = document.createElement('toolbar-group');
        const table = document.createElement('toolbar-group');
        const tableContents = document.createElement('toolbar-group');
        tableContents.hidden = true;
        cellContents.hidden = true;

        toolbar.append(cell);
        toolbar.append(table);

        const btnEditTableProperties = SVG.createButton({
            defaultState: {title: 'Edit table properties', symbolId: '#svg-table-edit'},
            onClick: () => {
                btnEditTableProperties.classList.toggle('active');
                tableContents.hidden = !tableContents.hidden;
                table.classList.toggle('drawer')
            },
            appendTo: table
        });

        const btnEditTableContent = SVG.createButton({
            defaultState: {title: 'Edit table contents', symbolId: '#svg-table-cell-edit'},
            onClick: () => {
                btnEditTableContent.classList.toggle('active');
                cellContents.hidden = !cellContents.hidden;
                cell.classList.toggle('drawer');
            },
            appendTo: cell
        });

        table.append(tableContents)
        cell.append(cellContents);

        this.#btnCaption = SVG.createButton({
            defaultState: {title: 'Toggle table caption', symbolId: '#svg-table-caption'},
            onClick: () => {
                if (this.#btnCaption.classList.contains('active')) {
                    this.#caption.remove();
                    this.#btnCaption.classList.remove('active');
                }
                else
                    this.#addCaption();
            },
            appendTo: tableContents
        });

        this.#btnHead = SVG.createButton({
            defaultState: {title: 'Toggle table head', symbolId: '#svg-table-head'},
            onClick: () => {
                if (this.#btnHead.classList.contains('active')) {
                    this.#head.remove();
                    this.#btnHead.classList.remove('active');
                }
                else
                    this.#addHead();

            },
            appendTo: tableContents
        });
        this.#btnFoot = SVG.createButton({
            defaultState: {title: 'Toggle table foot', symbolId: '#svg-table-foot'},
            onClick: () => {
                if (this.#btnFoot.classList.contains('active')) {
                    this.#foot.remove();
                    this.#btnFoot.classList.remove('active');
                }
                else
                    this.#addFoot();
            },
            appendTo: tableContents
        });

        const columns = document.createElement('toolbar-group');
        tableContents.append(columns);
        const columnsContents = document.createElement('toolbar-group');
        columnsContents.hidden = true;

        const btnColumns = SVG.createButton({
            defaultState: {title: 'Change column count', symbolId: '#svg-table-columns'},
            onClick: () => {
                btnColumns.classList.toggle('active');
                columnsContents.hidden = !columnsContents.hidden;
                columns.classList.toggle('drawer');
            },
            appendTo: columns
        });

        columns.append(columnsContents);

        const columnsInput = document.createElement('input');
        columnsInput.type = 'number';
        columnsInput.size = 2;
        columnsInput.min = 0;
        columnsInput.max = 99;
        this.#columnCount.subscribe({next: value => {
            columnsInput.value = value;
        }}, { getCurrent: true });
        columnsContents.append(columnsInput);

        const btnSaveColumns = SVG.createButton({
            defaultState: {title: 'Save new column count', symbolId: '#svg-check'},
            onClick: () => {
                const newCount = Number(columnsInput.value);
                const difference = newCount - this.#columnCount.getValue();

                if (difference < 0) {
                    modalPopupComponent.create({
                        title: 'Remove columns?',
                        prompt: `Removing the last ${Math.abs(difference)} columns will delete any data in their cells.`,
                        buttons: [
                            { type: 'warn', text: 'Remove', callbackFn: () => {
                                btnColumns.classList.remove('active');
                                columnsContents.hidden = true;
                                columns.classList.remove('drawer');
                                this.#removeColumns(-difference, newCount)
                            }},
                            { type: 'secondary', text: 'Cancel' }
                        ]
                    });
                    return;
                }

                if (difference > 0)
                    this.#addColumns(difference, newCount);

                btnColumns.classList.remove('active');
                columnsContents.hidden = true;
                columns.classList.remove('drawer');
            },
            appendTo: columnsContents
        });
        btnSaveColumns.classList.add('save');

        const rows = document.createElement('toolbar-group');
        tableContents.append(rows);
        const rowsContents = document.createElement('toolbar-group');
        rowsContents.hidden = true;

        const btnRows = SVG.createButton({
            defaultState: {title: 'Change row count', symbolId: '#svg-table-rows'},
            onClick: () => {
                btnRows.classList.toggle('active');
                rowsContents.hidden = !rowsContents.hidden;
                rows.classList.toggle('drawer');
            },
            appendTo: rows
        });

        rows.append(rowsContents);

        const rowsInput = document.createElement('input');
        rowsInput.type = 'number';
        rowsInput.size = 2;
        rowsInput.min = 0;
        rowsInput.max = 99;
        this.#rowCount.subscribe({next: value => {
            rowsInput.value = value;
        }}, { getCurrent: true });
        rowsContents.append(rowsInput);

        const btnSaveRows = SVG.createButton({
            defaultState: {title: 'Save new row count', symbolId: '#svg-check'},
            onClick: () => {
                const newCount = Number(rowsInput.value);
                const difference = newCount - this.#rowCount.getValue();

                if (difference < 0) {
                    modalPopupComponent.create({
                        title: 'Remove rows?',
                        prompt: `Removing the last ${Math.abs(difference)} rows will delete any data in their cells.`,
                        buttons: [
                            { type: 'warn', text: 'Remove', callbackFn: () => {
                                btnRows.classList.remove('active');
                                rowsContents.hidden = true;
                                rows.classList.remove('drawer');
                                this.#removeRows(-difference, newCount);
                            }},
                            { type: 'secondary', text: 'Cancel' }
                        ]
                    });
                    return;
                }

                if (difference > 0)
                    this.#addRows(difference, newCount);

                btnRows.classList.remove('active');
                rowsContents.hidden = true;
                rows.classList.remove('drawer');
            },
            appendTo: rowsContents
        });
        btnSaveRows.classList.add('save');

        /** @type {HTMLButtonElement[]} */
        const cellButtons = [];

        const btnCellType = SVG.createButton({
            defaultState: {title: 'Toggle heading', symbolId: '#svg-table-cell-type'},
            onClick: () => {
                if (!(this.#activeElement instanceof HTMLTableCellElement))
                    return console.error('Trying to toggle table cell mode without a table cell');

                btnCellType.disabled = true;

                const makeHeader = !btnCellType.classList.contains('active');
                const oldCell = this.#activeElement;

                const newCell = document.createElement(makeHeader ? 'th' : 'td');
                newCell.append(...oldCell.childNodes);
                newCell.contentEditable = 'plaintext-only';

                if (makeHeader) {
                    newCell.scope = oldCell.parentElement.parentElement.localName === 'thead'
                        ? 'col'
                        : 'row';
                }

                oldCell.replaceWith(newCell);
                this.#activeElement = newCell;
                newCell.focus();
                btnCellType.classList.toggle('active', makeHeader);
                btnCellType.disabled = false;
            },
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellType);

        const btnCellExtendRight = SVG.createButton({
            defaultState: {title: 'Extend cell to the next column', symbolId: '#svg-table-cell-extend-right'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellExtendRight);

        const btnCellExtendDown = SVG.createButton({
            defaultState: {title: 'Extend cell to the next row', symbolId: '#svg-table-cell-extend-down'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellExtendDown);

        const btnCellSplitHorizontally = SVG.createButton({
            defaultState: {title: 'Split merged cell horizontally', symbolId: '#svg-table-cell-split-horizontally'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellSplitHorizontally);

        const btnCellSplitVertically = SVG.createButton({
            defaultState: {title: 'Split merged cell vertically', symbolId: '#svg-table-cell-split-vertically'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellSplitVertically);

        const btnColumnLeft = SVG.createButton({
            defaultState: {title: 'Create new column to the left', symbolId: '#svg-table-column-left'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnColumnLeft);

        const btnColumnRight = SVG.createButton({
            defaultState: {title: 'Create new column to the right', symbolId: '#svg-table-column-right'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnColumnRight);

        const btnRowAbove = SVG.createButton({
            defaultState: {title: 'Create new row above', symbolId: '#svg-table-row-above'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnRowAbove);

        const btnRowBelow = SVG.createButton({
            defaultState: {title: 'Create new row below', symbolId: '#svg-table-row-below'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnRowBelow);

        const clickFocus = (event) => {
            /** @type {HTMLElement} */
            const target = event.target;
            this.#activeElement = target;

            const isCell = target instanceof HTMLTableCellElement;
            cellButtons.forEach(btn => btn.disabled = !isCell);
            btnCellType.classList.toggle('active', target.localName === 'th');
        };

        this.#content.addEventListener('click', clickFocus);
        this.#content.addEventListener('focusin', clickFocus);

        this.#content.addEventListener('focusout', event => {
            /** @type {HTMLElement} */
            const target = event.target;

            if (!this.#shadowRoot.contains(event.relatedTarget)) {
                this.#activeElement = null;
                cellButtons.forEach(btn => btn.disabled = true);
                btnCellType.classList.remove('active');
            }

            if ( (target instanceof HTMLTableCellElement || target instanceof HTMLTableCaptionElement)
                && !target.textContent.trim() )
                target.textContent = '';
        });
    }
}

customElements.define('content-table', ContentTableElement);


/* IMPORT: /js/custom-elements/content-editor/content-text-element.js */



/* IMPORT: /js/framework/custom-elements/content-editable.js */



class ContentTextElement extends ContentEditable {
    constructor() { super(['div', 'p']); }

    connectedCallback() { super.connectedCallback(); }

    disconnectedCallback() { super.disconnectedCallback(); }

    /** @param {'div'|'p'} localName  */
    setType(localName) { super.setType(localName); }
}

customElements.define('content-text', ContentTextElement);


/* IMPORT: /js/custom-elements/content-editor/content-toolbar-element.js */




/* IMPORT: /js/custom-elements/date-time.element.js */



/* IMPORT: /js/utilities/format-date.utility.js */



class DateTimeElement extends HTMLElement {
    constructor() { super(); }

    connectedCallback() {
        const dateString = this.getAttribute('date-string')?.trim();

        if (!dateString)
            return;

        this.#formatDateTime(dateString);
    }

    disconnectedCallback() {}

    /** @param {Date} date  */
    setDateTime(date) {
        this.setAttribute('date-string', formatDate(date));
        this.#formatDateTime();
    }

    /**
     * @param {string} dateString 
     */
    #formatDateTime(dateString) {
        try {
            const today = new Date();
            const parsedDate = new Date(dateString);

            this.title = formatDate(parsedDate);

            const useRelativeDate = this.hasAttribute('relative-date') && this.getAttribute('relative-date')?.trim() !== 'false';
            
            if(useRelativeDate) {
                const hourDifference = (today - parsedDate) / (1000 * 60 * 60);

                if (hourDifference < 1) {
                    this.textContent = Math.floor(hourDifference * 60) + 'm ago';
                    return;
                }

                if (hourDifference < 24) {
                    this.textContent = Math.floor(hourDifference) + 'h ago';
                    return;
                }

                today.setHours(0, 0, 0, 0);
                const startOfDate = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate(), 0, 0, 0, 0);
                const dayDifference = Math.round((today - startOfDate) / (1000 * 60 * 60 * 24));

                if (dayDifference === 1) {
                    this.textContent = 'Yesterday, ' + parsedDate.toLocaleTimeString();
                    return;
                }
            }

            this.textContent = parsedDate.toLocaleString();
        }
        catch (e) {
            this.textContent = 'Error parsing date';
        }
    }
}

customElements.define('date-time', DateTimeElement);


/* IMPORT: /js/custom-elements/fullscreen-image.element.js */



const fullscreenImageTag = 'fullscreen-image';

class FullscreenImageElement extends HTMLElement {
    /** @type {HTMLElement} */ #imageWrapper;
    /** @type {() => void} */ #onClose;

    constructor() {
        const component = super();
    }

    connectedCallback() {
        this.toggleAttribute('hidden', true);
        this.toggleAttribute('display-contents', true);
        const shadow = this.attachShadow({ mode: 'open' });

        const fullscreenContainer = document.createElement('fullscreen-container');
        shadow.appendChild(fullscreenContainer);

        const btnClose = document.createElement('button');
        const targetSymbol = document.querySelector('#svg-close');

        if (targetSymbol) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', targetSymbol.getAttribute('viewBox'));
            svg.setAttribute('width', '2em');
            svg.setAttribute('height', '2em');
            svg.setAttribute('fill', 'currentColor');
            svg.innerHTML = targetSymbol.innerHTML;
            btnClose.appendChild(svg);
        }
        else
            btnClose.textContent = 'Close';

        fullscreenContainer.appendChild(btnClose);
        btnClose.addEventListener('click', () => this.close());

        this.#imageWrapper = document.createElement('image-wrapper');
        fullscreenContainer.appendChild(this.#imageWrapper);

        const baseCSS = new CSSStyleSheet();
        baseCSS.replaceSync(`
            fullscreen-container {
                display: block;
                position: fixed;
                inset: 0;
                background-color: #000;
                z-index: 999;
            }

            button {
                position: absolute;
                inset: 0 0 auto auto;
                border: none;
                background: transparent;
                font-size: 2rem;
                color: #fff;
                cursor: pointer;

                &:hover {
                    color: var(--clr-primary);
                }
            }

            image-wrapper {
                display: flex block;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                height: calc(100% - 4rem);
                margin-block: 2rem;
            }

            img {
                max-height: 100%;
                max-width: 100%;
            }
        `);
        shadow.adoptedStyleSheets.push(baseCSS);
    }

    disconnectedCallback() {}

    /** 
     * @param {HTMLImageElement} img 
     * @param {() => void} [onClose=null] 
     */
    show(img, onClose = null) {
        this.#onClose = onClose;
        /** @type {HTMLImageElement} */
        const clone = img.cloneNode();
        clone.removeAttribute('style');
        this.#imageWrapper.replaceChildren(clone);
        this.toggleAttribute('hidden', false);
    }

    close() {
        this.toggleAttribute('hidden', true);
        this.#onClose?.call(this);
        this.#onClose = null;
    }
}

customElements.define(fullscreenImageTag, FullscreenImageElement);

/** @type {FullscreenImageElement} */
const fullscreenImage = document.createElement(fullscreenImageTag);
document.querySelector('body')?.appendChild(fullscreenImage);


/* IMPORT: /js/custom-elements/img-gallery.element.js */



/* IMPORT: /js/constants/meta-constants.js */




/* IMPORT: /js/custom-elements/fullscreen-image.element.js */




/* IMPORT: /js/services/image-gallery.service.js */



const imgGalleryTag = 'img-gallery';

class ImgGalleryElement extends HTMLElement {
    static observedAttributes = [
        'gallery-id',
        'aspect-ratio',
        'width',
        'transition-time',
        'wait-time'
    ];

    #service;
    #listener;

    /** @type {ShadowRoot} */ #shadow;
    /** @type {HTMLElement} */ #galleryContainer;
    /** @type {HTMLElement} */ #slideContainer;

    /** @type {number} */ #galleryId;
    /** @type {number} */ #waitTime;

    /** @type {string} */ static #defaultAspectRatio = '1';
    /** @type {number} */ static #defaultTransitionTime = 2000;
    /** @type {number} */ static #defaultWaitTime = 2000;
    /** @type {string} */ static #defaultWidth = '75%';

    /** @type {boolean} */ #isHovered;
    /** @type {boolean} */ #isFocused;
    /** @type {boolean} */ #isFullscreen;
    /** @type {boolean} */ #isSliding;
    /** @type {number} */ #timeoutId;

    #cssBase = new CSSStyleSheet();
    #cssAspectRatio = new CSSStyleSheet();
    #cssTransitionTime = new CSSStyleSheet();
    #cssWaitTime = new CSSStyleSheet();
    #cssWidth = new CSSStyleSheet();

    #transitionTimeout;

    constructor() {
        super();
        this.#service = imageGalleryService;
    }

    /**
     * @param {string} name 
     * @param {string} _ Old value
     * @param {string} newValue 
     */
    attributeChangedCallback(name, _, newValue) {
        switch (name) {
            case 'gallery-id':
                if (this.#galleryId === undefined)
                    return;

                this.#processGalleryId(newValue);
                return;

            case 'aspect-ratio':
                this.#processAspectRatio(newValue);
                return;

            case 'width':
                this.#processWidth(newValue);
                return;

            case 'transition-time':
                this.#processTransitionTime(newValue);
                return;

            case 'wait-time':
                this.#processWaitTime(newValue);
                return;
        }
    }

    connectedCallback() {
        this.toggleAttribute('display-contents', true);
        
        this.#shadow = this.attachShadow({ mode: 'open' });
        this.#shadow.adoptedStyleSheets = [
            this.#cssBase,
            this.#cssAspectRatio,
            this.#cssTransitionTime,
            this.#cssWaitTime,
            this.#cssWidth
        ];
        
        this.#galleryContainer = document.createElement('gallery-container');
        this.#galleryContainer.contentEditable = 'false';
        this.#galleryContainer.tabIndex = 0;

        this.#slideContainer = document.createElement('image-container');

        const btnPrev = document.createElement('button');
        btnPrev.textContent = '<';
        btnPrev.classList.add('prev');
        btnPrev.title = 'Previous';
        btnPrev.ariaLabel = 'Previous image';
        btnPrev.addEventListener('click', () => this.#prev());

        const btnNext = document.createElement('button');
        btnNext.textContent = '>';
        btnNext.classList.add('next');
        btnNext.title = 'Next';
        btnNext.ariaLabel = 'Next image';
        btnNext.addEventListener('click', () => this.#next());

        this.#galleryContainer.replaceChildren(btnPrev, this.#slideContainer, btnNext);

        this.#shadow.appendChild(this.#galleryContainer);

        this.#processGalleryId(this.getAttribute('gallery-id'));
        this.setupDefaults();

        this.#listener = this.#service.galleries.subscribe({
            nextIndexed: (_, gallery) => {
                if (gallery.id !== this.#galleryId)
                    return;

                this.#galleryContainer.ariaLabel = gallery.title;
                this.#galleryContainer.ariaDescription = gallery.description;
                this.#fillImages(gallery.imageIds);
            }
        });

        this.#galleryContainer.addEventListener('mouseenter', () => {
            this.#isHovered = true;
            clearTimeout(this.#timeoutId);
        });
        this.#galleryContainer.addEventListener('focusin', () => {
            this.#isFocused = true;
            clearTimeout(this.#timeoutId);
        });

        this.#galleryContainer.addEventListener('mouseleave', () => {
            this.#isHovered = false;
            this.#scheduleTransition();
        });
        this.#galleryContainer.addEventListener('focusout', () => {
            this.#isFocused = false;
            this.#scheduleTransition();
        });

        this.#galleryContainer.addEventListener('animationend', () => {
            this.#isSliding = false;
            this.#scheduleTransition()
        });

        this.#galleryContainer.addEventListener('keydown', event => {
            if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey)
                return;

            switch (event.key) {
                case 'ArrowLeft':
                    event.preventDefault();
                    event.stopPropagation();
                    btnPrev.click();
                    return;

                case 'ArrowRight':
                    event.preventDefault();
                    event.stopPropagation();
                    btnNext.click();
                    return;
            }
        });

        this.#cssBase.replaceSync(`
            gallery-container {
                display: block;
                position: relative;
                margin-block: 1em;
                border-radius: var(--size-xs);
                max-width: 90%;
                overflow: hidden;
            }

            image-container {
                display: block flex;
                width: 100%;
                height: 100%;
                position: relative;
                align-items: center;
                overflow: hidden;
                z-index: 1;
            }

            gallery-container:not(:hover, :focus) button {
                display: none;
            }

            button {
                position: absolute;
                top: 0;
                bottom: 0;
                width: 2rem;
                z-index: 3;
            }
            
            .prev {
                left: 0;
            }

            .next {
                right: 0;
            }

            .image-container > * {
                position: relative;
                z-index: 1;
            }

            img {
                height: 100%;
                object-fit: cover;
                cursor: pointer;
            }

            .cover {
                transform: translateX(-100%);
            }

            .cover,
            .slide-in,
            .slide-out {
                z-index: 2;
            }
                
            @keyframes slide-in {
                from { transform: translateX(0); }
                to { transform: translateX(-100%); }
            }

            @keyframes slide-out {
                from { transform: translateX(-100%); }
                to { transform: translateX(0); }
            }
        `);
    }

    disconnectedCallback() {
        this.#listener.unsubscribe();
    }

    /** 
     * @param {number[]} imageIds  
     * @param {HTMLElement} container
     */
    #fillImages(imageIds) {
        const container = this.#slideContainer;
        container.textContent = '';

        for (let i = 0; i < imageIds.length; i++) {
            const imageId = imageIds[i];

            const image = this.#service.getImage(imageId);
            const img = document.createElement('img');
            img.src = imageGalleryPath + image.filename;
            img.ariaLabel = image.title;
            img.title = image.title;
            img.alt = image.description;
            img.ariaDescription = image.description;
            container.appendChild(img);

            if (i === 1)
                img.classList.add('slide-in');

            img.addEventListener('click', () => {
                clearTimeout(this.#timeoutId);
                this.#isFullscreen = true;
                
                fullscreenImage.show(img, () => {
                    this.#isFullscreen = false;
                    this.#scheduleTransition();
                });
            });
        }
    }

    #next() {
        const container = this.#slideContainer;

        if (container.childElementCount < 2)
            return;

        if (this.#isSliding)
            return;

        this.#isSliding = true;
        
        container.appendChild(container.firstElementChild);
        container.firstElementChild.classList.value = '';
        container.firstElementChild.nextElementSibling.classList.value = 'slide-in';
    }

    #prev() {
        const container = this.#slideContainer;

        if (container.childElementCount < 2)
            return;

        if (this.#isSliding)
            return;

        this.#isSliding = true;

        const nextSibling = container.firstElementChild.nextElementSibling;
        nextSibling.classList.value = 'slide-out';

        nextSibling.addEventListener('animationend', event => {
            event.stopPropagation();
            this.#isSliding = false;
            
            nextSibling.classList.value = '';
            container.prepend(container.lastElementChild);
            container.firstElementChild.nextSibling.classList.value = 'cover';
        }, { once: true });
    }

    /** @param {string} value  */
    #processAspectRatio(value) {
        const aspectRatio = value?.match(/^\d+(?:\/\d+)?$/)
            ?.at(0)
            ?? ImgGalleryElement.#defaultAspectRatio;

        this.#cssAspectRatio.replaceSync(`
            gallery-container {
                aspect-ratio: ${aspectRatio};
            }

            img {
                aspect-ratio: ${aspectRatio};
            }
        `);
    }

    /** @param {string} value  */
    #processGalleryId(value) {
        this.#galleryId = Number(value ?? 0);

        this.#service.getGallery(this.#galleryId, gallery => {
            this.#galleryContainer.ariaLabel = gallery.title;
            this.#galleryContainer.ariaDescription = gallery.description;

            this.#fillImages(gallery.imageIds);
        });
    }

    /** @param {string} value  */
    #processTransitionTime(value) {
        let transitionTime = this.#durationStringToMilliseconds(value);

        if (transitionTime < 0)
            transitionTime = ImgGalleryElement.#defaultTransitionTime;

        clearTimeout(this.#transitionTimeout);

        this.#transitionTimeout = setTimeout(() => {
            this.#cssTransitionTime.replaceSync(`
                .slide-in {
                    animation: slide-in ${transitionTime}ms forwards;
                }

                .slide-out {
                    animation: slide-out ${transitionTime}ms forwards;
                }
            `);
        }, this.#waitTime);
    }

    /** @param {string} value  */
    #processWaitTime(value) {
        const milliseconds = this.#durationStringToMilliseconds(value)
        
        if (milliseconds < 0) {
            this.#waitTime = ImgGalleryElement.#defaultWaitTime;
            return;
        }

        this.#waitTime = milliseconds;
    }

    /** @param {string} value  */
    #processWidth(value) {
        const match = value?.toLowerCase()
            .match(/^(\d+)([a-z]*|%)$/);

        const width = match[0]
            ? (match[1] + ( match[2] ? match[2] : 'px' ) )
            : null;

        this.#cssWidth.replaceSync(`
            gallery-container {
                width: ${width ?? ImgGalleryElement.#defaultWidth};
            }
        `);
    }

    #scheduleTransition() {
        if (this.#isHovered || this.#isFocused || this.#isFullscreen)
            return;

        this.#timeoutId = setTimeout(() => this.#next(), this.#waitTime);
    }

    setupDefaults() {
        if (!this.hasAttribute('aspect-ratio'))
            this.#processAspectRatio(null);
        if (!this.hasAttribute('width'))
            this.#processWidth(null);
        if (!this.hasAttribute('wait-time'))
            this.#processWaitTime(null);
        if (!this.hasAttribute('transition-time'))
            this.#processTransitionTime(null);
    }

    /**
     * @param {string|null} timeString 
     * @returns {number}
     */
    #durationStringToMilliseconds(timeString) {
        if (!timeString)
            return -1;

        const match = timeString.toLowerCase().match(/^(\d+)(?:(?:(?:\.\d+)?s)|(ms))$/);

        if (!match)
            return -1;

        if (match[2]) return match[1];

        return 1000 * Number(match[0].substring(0, match[0].length - 1));
    }
}

customElements.define(imgGalleryTag, ImgGalleryElement);


/* IMPORT: /js/custom-elements/img-wrapper.element.js */



/* IMPORT: /js/constants/meta-constants.js */




/* IMPORT: /js/custom-elements/fullscreen-image.element.js */




/* IMPORT: /js/services/image-gallery.service.js */



const imgWrapperTag = 'img-wrapper';

class ImgWrapperElement extends HTMLElement {
    static observedAttributes = [
        'image-id',
        'aspect-ratio',
        'width',
        'height',
        'fullscreen-click'
    ];

    /** @type {ImgWrapperElement} */ #self;
    #service;
    #listener;

    /** @type {number} */ #imageId;

    /** @type {ShadowRoot} */ #shadow;
    #image;

    constructor() {
        const element = super();
        this.#service = imageGalleryService;

        this.#self = element;
        this.#shadow = element.attachShadow({ mode: 'open'});
        this.#image = document.createElement('img');

        this.#showInFullscreen = this.#showInFullscreen.bind(this);
    }

    /**
     * @param {string} name 
     * @param {string} _ Old value
     * @param {string} newValue 
     */
    attributeChangedCallback(name, _, newValue) {
        switch (name) {
            case 'image-id':
                this.#processImageId(newValue);
                return;

            case 'aspect-ratio':
                this.#processAspectRatio(newValue);
                return;

            case 'width':
                this.#processSize(newValue, 'width');
                return;

            case 'height':
                this.#processSize(newValue, 'height');
                return;

            case 'fullscreen-click':
                this.#processFullscreenClick(newValue);
                return;
        }

        if (this.#image.getAttribute('style') === '')
            this.#image.removeAttribute('style');
    }

    connectedCallback() {
        this.toggleAttribute('display-contents', true);

        this.#listener = this.#service.images.subscribe({
            nextIndexed: (_, image) => {
                if (image.id === this.#imageId)
                    this.#fillImageData(image);
            }
        });
    }

    disconnectedCallback() {
        this.#listener.unsubscribe();
    }

    /**
     * @param {{filename: string, title: string, description: string}} source 
     */
    #fillImageData(source) {
        if (!source) {
            // TODO: Make a "missing image" style icon for both this and the gallery instead of text
            this.#shadow.appendChild(document.createTextNode(`Invalid Image ID: ${this.#imageId}`));
            return;
        }

        const img = this.#image;

        img.src = imageGalleryPath + source.filename;
        img.ariaLabel = source.title;
        img.title = source.title;
        img.alt = source.description;
        img.ariaDescription = source.description;

        this.#shadow.replaceChildren(this.#image);
    }

    /** @param {string} value  */
    #processImageId(value) {
        this.#imageId = Number(value ?? 0);

        this.#service.getImageCallback(this.#imageId, image => this.#fillImageData(image));
    }

    /** @param {string} value  */
    #processAspectRatio(value) {
        const aspectRatio = value?.match(/^\d+(?:\/\d+)?$/)
            ?.at(0);

        this.#image.style.aspectRatio = aspectRatio ?? null;
        this.#image.style.objectFit = aspectRatio ? 'cover' : null;
    }

    /** @param {string} value */
    #processFullscreenClick(value) {
        const active = ['', 'true', 'yes', '1'].includes(value.toLowerCase());

        this.#image.style.cursor = active ? 'pointer' : null;

        if (active)
            this.#image.addEventListener('click', this.#showInFullscreen);
        else
            this.#image.addEventListener('click', this.#showInFullscreen);
    }

    /**
     * @param {string} value
     * @param {('width'|'height')} property
    */
    #processSize(value, property) {
        const match = value?.toLowerCase()
            .match(/^(\d+)([a-z]*|%)$/);

        if (match?.at(0) == undefined) {
            this.#image.style.removeProperty(property);
            return;
        }

        const size = match[1] + ( match[2] ? match[2] : 'px' );

        this.#image.style.setProperty(property, size);
    }

    #showInFullscreen = () => {
        fullscreenImage.show(this.#image);
    }
}

customElements.define(imgWrapperTag, ImgWrapperElement);


/* IMPORT: /js/custom-elements/input-errors.element.js */



/* IMPORT: /js/utilities/string.utility.js */



class InputErrorsElement extends HTMLElement {
    static #errorClasses = Object.freeze({
        required: 'error-required',
        tooShort: 'error-too-short',
        tooLong: 'error-too-long',
        mismatch: 'error-mismatch',
        other: 'error-other'
    });

    /** @type {HTMLInputElement} */ #input;
    /** @type {HTMLDivElement} */ #output;

    constructor() { super(); }

    connectedCallback() {
        this.#input = this.querySelector('input');
        this.#output = this.querySelector('.errors');

        if (!this.#input) {
            console.error(`No input element found in InputErrors element: ${this}`);
            return;
        }

        if (!this.#output) {
            this.#output = document.createElement('div');
            this.#output.classList.add('errors');
            this.appendChild(this.#output);
        }
    }

    disconnectedCallback() {}

    get name() { return this.#input.name; }

    /** @param {string|string[]|InputErrors} errorData */
    set(errorData) {
        if (typeof errorData === 'string') {
            this.#addErrorMessage(errorData);
            this.#input.classList.add(InputErrorsElement.#errorClasses.other);
            return;
        }

        if (Array.isArray(errorData)) {
            for (const error of errorData) {
                this.#addErrorMessage(error);
                this.#input.classList.add(InputErrorsElement.#errorClasses.other);
            }
            return;
        }

        for (const error in errorData) {
            const errorClass = InputErrorsElement.#errorClasses[error];

            if (!errorClass) {
                console.error('Unsupported error from backend in InputErrors');
                continue;
            }
            
            this.#input.classList.add(errorClass);

            const message = this.#input.dataset[toCamelCase(errorClass, 'kebab')];

            if (message)
                this.#addErrorMessage(message);
        }

    }

    clear() {
        for (const error in InputErrorsElement.#errorClasses)
            this.#input.classList.remove(InputErrorsElement.#errorClasses[error]);
        
        this.#output.textContent = '';
    }

    /** @param {string} text  */
    #addErrorMessage(text) {
        const div = document.createElement('div');
        div.textContent = text;
        this.#output.appendChild(div);
    }
}
customElements.define('input-errors', InputErrorsElement);

/**
 * @typedef InputErrors
 * @type {object}
 * @property {true=} required
 * @property {true=} tooShort
 * @property {true=} tooLong
 * @property {true=} mismatch
 */


/* IMPORT: /js/custom-elements/input-file.element.js */

class InputFileElement extends HTMLElement {
    /** @type {InputFileElement} */
    #self;
    #buttonAttributes = [ 'title' ];
    #fileInputAttributes = [ 'name', 'accept', 'required' ];
    /** @type {HTMLInputElement} */
    #input;

    constructor() {
        const component = super();
        this.#self = component;
    }

    connectedCallback() {
        const self = this.#self;
        const shadow = self.attachShadow({ mode: 'open' });
        const text = self.textContent;
        self.textContent = '';

        const input = document.createElement('input');
        this.#input = input;
        input.type = 'file';
        input.style.display = 'none';
        for (const attribute of this.#fileInputAttributes)
            self.hasAttribute(attribute) && input.setAttribute(attribute, self.getAttribute(attribute));

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        for (const attribute of this.#buttonAttributes) {
            self.hasAttribute(attribute) && button.setAttribute(attribute, self.getAttribute(attribute));
            self.removeAttribute(attribute);
        }
        button.addEventListener('click', () => input.click());

        self.appendChild(input);
        shadow.appendChild(button);
    }

    disconnectedCallback() {}

    /** @returns {FileList} */
    get files() { return this.#input.files; }

    /** @returns {string} */
    get value() { return this.#input.value; }

    /** @returns {string} */
    get defaultValue() { return this.#input.defaultValue; }

    /** @returns {boolean} */
    checkValidity() { return this.#input.checkValidity(); }
}

customElements.define('input-file', InputFileElement);

/* Components */


/* IMPORT: /js/components/account-menu-component.js */



/* IMPORT: /js/services/session.service.js */



class AccountMenuComponent extends HTMLElement {
    /** @type {HTMLFormElement} */ #form;
    /** @type {NodeListOf<HTMLInputElement>} */ #inputs;
    /** @type {HTMLButtonElement} */ #loginButton;
    /** @type {HTMLDivElement} */ #errorContainer;

    constructor() { super(); }

    connectedCallback() {
        const toggle = this.querySelector('#account-menu-toggle');
        const accountMenu = this.querySelector('account-menu');
        const menuLoggedOut = accountMenu.querySelector('[menu-logged-out]');
        const menuLoggedIn = accountMenu.querySelector('[menu-logged-in]');
        this.#form = accountMenu.querySelector('form');

        toggle.addEventListener('click', (event) => {
            event.preventDefault();
            accountMenu.toggleAttribute('hidden');
        });

        accountMenu.querySelector('.account-menu__logout').addEventListener('click',
            (event) => {
                event.preventDefault();
                sessionService.logout();
            }
        );

        sessionService.isLoggedIn.subscribe({
            next: value => {
                menuLoggedIn.toggleAttribute('hidden', !value);
                menuLoggedOut.toggleAttribute('hidden', !!value);
            }
        });

        this.#loginFormSetup();
    }

    disconnectedCallback() {}

    /**
     * @param {HTMLElement} element 
     * @param {string} message 
     */
    #addErrorMessage(element, message) {
        const newError = document.createElement('div');
        newError.classList.add('error');
        newError.innerHTML = message;
        element.appendChild(newError);
    }

    /** @param {HTMLInputElement} inputField */
    #clearErrorStatus(inputField) {
        inputField.classList.remove('error');

        if (inputField.nextElementSibling?.hasAttribute('input-errors'))
            inputField.nextElementSibling.innerHTML = '';
    }

    async login() {
        this.#loginButton.disabled = true;
        this.#errorContainer.textContent = '';
        const formData = new FormData(this.#form);

        const response = await sessionService.login(formData);

        if (response.success) {
            this.#form.reset();
            return;
        }

        this.#errorContainer.innerHTML = '';
        response.errors.forEach(
            error => this.#addErrorMessage(this.#errorContainer, error)
        );
    }

    #loginFormSetup() {
        const form = this.#form;
        this.#inputs = form.querySelectorAll('[pattern]');
        this.#loginButton = form.querySelector('[type="submit"]');
        this.#errorContainer = form.querySelector('#login-errors');

        let disableInput = false;
        this.#inputs.forEach(input => {
            if (!input.checkValidity())
                disableInput = true;

            input.addEventListener('input', () => this.#validateForm(input, 'input'));
            input.addEventListener('change', () => this.#validateForm(input, 'change'));
        });
        this.#loginButton.disabled = disableInput;

        form.addEventListener('submit', (event) => {
            event.preventDefault();
            this.login();
        });
    }

    /** @param {HTMLInputElement} inputField */
    #updateErrorStatus(inputField) {
        inputField.classList.add('error');

        if (inputField.nextElementSibling?.hasAttribute('input-errors')) {
            inputField.nextElementSibling.textContent = '';

            if (inputField.validity.tooShort)
                this.#addErrorMessage(inputField.nextElementSibling, inputField.dataset.tooShort);
            else if (inputField.validity.tooLong)
                this.#addErrorMessage(inputField.nextElementSibling, inputField.dataset.tooLong);
            if (inputField.validity.patternMismatch)
                this.#addErrorMessage(inputField.nextElementSibling, inputField.dataset.mismatch);
        }
    }

    /**
     * @param {HTMLInputElement} source 
     * @param {'change'|'input'} eventType 
     */
    #validateForm(source, eventType) {
        let isValid = true;

        this.#inputs.forEach(input => {
            if (input.checkValidity()) {
                if (eventType === 'input' && input === source)
                    this.#clearErrorStatus(input);

                return;
            }

            if (eventType === 'change' && input === source)
                this.#updateErrorStatus(input);

            isValid = false;
        });

        this.#loginButton.disabled = !isValid;
    }
}

customElements.define('account-menu-component', AccountMenuComponent);



/* IMPORT: ./components/blog-editor.js */



/* IMPORT: /js/components/blog/blog-form-component.js */



/* IMPORT: /js/components/content-editor-component.js */



/* IMPORT: /js/custom-elements/content-editor/content-container-element.js */




/* IMPORT: /js/custom-elements/content-editor/content-divider-element.js */




/* IMPORT: /js/framework/custom-elements/content-editable.js */




/* IMPORT: /js/custom-elements/content-editor/content-list-element.js */




/* IMPORT: /js/custom-elements/content-editor/content-table-element.js */




/* IMPORT: /js/custom-elements/content-editor/content-text-element.js */




/* IMPORT: /js/custom-elements/content-editor/content-toolbar-element.js */




/* IMPORT: /js/utilities/emitter.js */




/* IMPORT: /js/components/modal-popup-component.js */



class ContentEditorComponent extends HTMLElement {
    static CONTAINER_NAME = customElements.getName(ContentContainerElement);
    static DIVIDER_NAME = customElements.getName(ContentDividerElement);
    static LIST_NAME = customElements.getName(ContentListElement);
    static TABLE_NAME = customElements.getName(ContentTableElement);
    static TEXT_NAME = customElements.getName(ContentTextElement);
    static TOOLBAR_NAME = customElements.getName(ContentToolbarElement);

    #headingText = new Emitter('');
    /** @type {1|2|3|4|5|6} */ #baseHeadingLevel;
    /** @type {Object.<string, { name: string, attributes: string[] }>} */ #validInlineTags;
    /** @type {Object.<string, { name: string, attributes: string[] }>} */ #validBlockTags;
    #placeholders = { regular: '', focused: '' };

    /** @type {HTMLHeadingElement} */ #heading;
    /** @type {ContentToolbarElement} */ #toolbar;
    /** @type {ContentDividerElement} */ #divider;

    constructor() { super(); }

    connectedCallback() {
        this.setAttribute('tabindex', '0');

        this.#validInlineTags = JSON.parse(this.dataset.validInlineTags) ?? {};
        this.#validBlockTags = JSON.parse(this.dataset.validBlockTags) ?? {};
        this.#baseHeadingLevel = Math.min(Math.max(Math.floor(Number(this.dataset.headingBaseLevel)), 1), 6);

        this.#heading = document.createElement(`h${this.#baseHeadingLevel}`);
        this.prepend(this.#heading);

        this.#headingText.subscribe({next: text => {
            this.#heading.textContent = text;
        }}, {getCurrent: true});

        this.#placeholders.regular = this.dataset.placeholder;
        this.#placeholders.focused = this.dataset.placeholderFocused;

        this.#toolbar = document.createElement(ContentEditorComponent.TOOLBAR_NAME);
        this.#toolbar.setButtonLabels(JSON.parse(this.dataset.toolbarLabels));
        this.appendChild(this.#toolbar);

        this.#divider = this.querySelector(ContentEditorComponent.DIVIDER_NAME)
            ?? document.createElement(ContentEditorComponent.DIVIDER_NAME);
        this.#divider.setText(this.dataset.dividerText);

        this.addEventListener('click', event => this.#toolbarControl(event));
        this.addEventListener('focusin', event => this.#toolbarControl(event));

        this.addEventListener('content-add', event => {
            event.stopPropagation();
            this.#insertNewContainer('beforebegin', this.#toolbar);
        });

        this.addEventListener('content-remove', event => {
            event.stopPropagation();

            /** @type {HTMLElement} */
            const container = this.#toolbar.parentElement;

            if (container === this || !this.contains(container)) {
                console.error('Trying to remove something out of bounds');
                return;
            }
            
            modalPopupComponent.create({
                prompt: this.dataset.removeContainerPrompt,
                buttons: [
                    {
                        text: this.dataset.removeContainerKeepContents,
                        type: 'primary',
                        callbackFn: () => {
                            container.parentElement.append(this.#toolbar);
                            container.replaceWith(...container.children);
                        }
                    },
                    {
                        text: this.dataset.removeContainerYes,
                        type: 'warn',
                        callbackFn: () => {
                            container.parentElement.append(this.#toolbar);
                            container.remove();
                        }
                    },
                    {
                        text: this.dataset.removeContainerNo
                    }
                ]
            })
        });

        this.addEventListener('content-heading', event => {
            event.stopPropagation();
            /** @type {ContentContainerElement} */
            const container = this.#toolbar.parentElement;

            if (container === this) {
                console.error('Trying to insert a heading into content editor root');
                return;
            }

            container.setHeading();
            this.#toolbar.updateConfiguration();
        });

        this.addEventListener(ContentEditorComponent.LIST_NAME,
            /** @param {CustomEvent<{ type: 'ul'|'ol' }} event */
            event => {
                event.stopPropagation();
                
                const contentList = this.#createEditableContent(
                    'list', { altType: event.detail?.type }
                );

                if (this.#toolbar.parentElement === this) {
                    this.#insertNewContainer('beforebegin', this.#toolbar, contentList);
                    contentList.focusWithin();
                    return;
                }

                this.#toolbar.before(contentList);
                this.#toolbar.updateConfiguration();
                contentList.focusWithin();
            }
        );

        this.addEventListener(ContentEditorComponent.TABLE_NAME, event => {
            event.stopPropagation();

            modalPopupComponent.create({
                title: 'New table',
                inputs: [
                    { type: 'text', labelText: 'Caption:', name: 'caption', optional: true },
                    { type: 'checkbox', labelText: 'Use table head', name: 'head', optional: true },
                    { type: 'number', labelText: 'Columns:', name: 'columns', value: 2, minMax: [0, 100] },
                    { type: 'number', labelText: 'Rows:', name: 'rows', value: 2, minMax: [0, 100] },
                    { type: 'checkbox', labelText: 'Use table foot', name: 'foot', optional: true },
                ],
                buttons: [
                    {  type: 'primary', text: 'Create', callbackFn: (inputData) => {
                        /** @type {ContentTableElement} */
                        const contentTable = document.createElement(ContentEditorComponent.TABLE_NAME);
                        contentTable.createTable(
                            inputData.get('caption'),
                            Number(inputData.get('columns')),
                            Number(inputData.get('rows')),
                            !!inputData.get('head'),
                            !!inputData.get('foot')
                        );

                        if (this.#toolbar.parentElement === this) {
                            this.#insertNewContainer('beforebegin', this.#toolbar, contentTable);
                            return;
                        }

                        this.#toolbar.before(contentTable);
                        this.#toolbar.updateConfiguration();
                    }},
                    { type: 'secondary', text: 'Cancel', noValidation: true, quickCancel: true, callbackFn: () => {} }
                ]
            });
        });

        this.addEventListener(ContentEditorComponent.TEXT_NAME,
            /** @param {CustomEvent<{ after: boolean, contents: DocumentFragment }>} event */
            event => {
                event.stopPropagation();
                /** @type {HTMLElement} */
                const source = event.target;

                const contentText = this.#createEditableContent(
                    'text', { contents: event.detail?.contents }
                );

                if (source === this.#toolbar && source.parentElement === this) {
                    this.#insertNewContainer('beforebegin', source, contentText);
                    contentText.focusWithin();
                    return;
                }

                if (event.detail?.after)
                    source.after(contentText);
                else
                    source.before(contentText);

                this.#toolbar.updateConfiguration();
                contentText.focusWithin();
            }
        );

        this.addEventListener('content-divide', event => {
            event.stopPropagation();

            this.#toolbar.before(this.#divider);
        });
    }

    disconnectedCallback() {}

    setHeading(text = '') {
        if (typeof text === 'string') {
            this.#headingText.setValue(text);
            return;
        }

        console.error('Parameter "text" is not of string type');
    }


    /**
     * @param {'text'|'list'} type 
     * @param {object} param1
     * @param {DocumentFragment} [param1.contents] 
     * @param {string} [param1.altType]
     * @returns {ContentEditable|null}
     */
    #createEditableContent(type, { contents, altType } = {}) {
        /** @type {ContentEditable} */
        let editable = null;

        switch (type) {
            case 'text':
                editable = document.createElement(ContentEditorComponent.TEXT_NAME);
                break;
            case 'list':
                editable = document.createElement(ContentEditorComponent.LIST_NAME);
                break;
        }

        if (!editable)
            return null;

        editable.setValidInlineTags(this.#validInlineTags, this.#validBlockTags);
        editable.setPlaceholderText(this.#placeholders.regular, this.#placeholders.focused);

        if (altType)
            editable.setType(altType);

        if (contents)
            editable.appendWithin(contents);

        return editable;
    }

    /** 
     * @param {'beforebegin'|'afterend'} where 
     * @param {HTMLElement &
     * { parentElement: ContentEditorComponent|ContentContainerElement}} anchorElement 
     * @param {...Node} contents 
     * @returns {ContentContainerElement}
     * */
    #insertNewContainer(where, anchorElement, ...contents) {
        /** @type {ContentContainerElement} */
        const container = document.createElement(ContentEditorComponent.CONTAINER_NAME);
        container.setup(anchorElement.parentElement.headingLevel ?? this.#baseHeadingLevel)
        container.append(...contents);
        anchorElement.insertAdjacentElement(where, container);
        container.append(this.#toolbar);
        return container;
    }

    /** 
     * @param {HTMLElement} element  
     * @returns {(ContentEditorComponent|ContentContainerElement)?}
     */
    #findContainer(element) {
        while (element) {
            if (element === this || element.localName === ContentEditorComponent.CONTAINER_NAME)
                return element;

            element = element.parentElement;
        }

        return null;
    }

    /**
     * @param {ContentContainerElement} directionSource 
     * @param {HTMLElement} anchorElement 
     * @param {MouseEvent} mouseEvent 
     * @param {number} mouseEvent.clientX 
     * @param {number} mouseEvent.clientY 
     * @returns {'beforebegin'|'afterend'}
     */
    #getAdjacency(directionSource, anchorElement, { clientX, clientY }) {
        const rect = anchorElement.getBoundingClientRect();

        switch (getComputedStyle(directionSource).flexDirection) {
            case 'row':
                return (rect.left + (0.5 * rect.width)) < clientX
                    ? 'afterend' : 'beforebegin';
            case 'row-reverse':
                return (rect.left + (0.5 * rect.width)) > clientX
                    ? 'afterend' : 'beforebegin';
            case 'column':
                return (rect.top + (0.5 * rect.height)) < clientY
                    ? 'afterend' : 'beforebegin';
            case 'column-reverse':
                return (rect.top + (0.5 * rect.height)) > clientY
                    ? 'afterend' : 'beforebegin';
        }

        console.error('Unexpected flexDirection value');
        return 'afterend';
    }

    /**
     * @param {HTMLElement} element 
     * @param {'beforebegin'|'afterend'} where 
     */
    #putToolbarAdjacentTo(element, where) {
        if (element instanceof HTMLHeadingElement && where === 'beforebegin')
            return;

        element?.insertAdjacentElement(where, this.#toolbar);
    }

    /**
     * @param {FocusEvent} event 
     * @param {HTMLElement} target 
     * @param {ContentContainerElement} container 
     */
    #setToolbarPositionByFocus(event, target, container) {
        // TODO
    }

    /**
     * @param {MouseEvent} event 
     * @param {HTMLElement} target 
     * @param {ContentContainerElement} container 
     */
    #setToolbarPositionByMouse(event, target, container) {
        if (target !== container) {
            target.after(this.#toolbar);
            return;
        }

        for (const child of container.children) {
            if (this.#getAdjacency(container, child, event) === 'beforebegin') {
                this.#putToolbarAdjacentTo(child, 'beforebegin');
                return;
            }
        }

        container.append(this.#toolbar);
    }

    /** @param {PointerEvent|FocusEvent} event */
    #toolbarControl(event) {
        /** @type {HTMLElement} */
        let target = event.target;

        if (target instanceof ContentToolbarElement)
            return;

        const date = new Date();
        this.nextElementSibling.textContent = `${date.getSeconds()}.${date.getMilliseconds()} : ${target.localName}`;

        const container = this.#findContainer(target);

        if (!container) {
            console.error('No container found');
            return;
        }

        if (target !== container) {
            target = Array.from(container.children).find(child => child.contains(target));
        }

        if (event.type.includes('click'))
            this.#setToolbarPositionByMouse(event, target, container);
        else
            this.#setToolbarPositionByFocus(event, target, container);
    }
}

customElements.define('content-editor-component', ContentEditorComponent);


class BlogFormComponent extends HTMLElement {
    /** @type {HTMLFormElement} */ #form;
    
    /** @type {HTMLInputElement} */ #inputTitle;

    /** @type {ContentEditorComponent} */ #editor;

    constructor() { super(); }

    connectedCallback() {
        this.#form = this.querySelector('form');
        const formId = this.#form.id;
        this.#editor = this.querySelector(customElements.getName(ContentEditorComponent));

        this.#inputTitle = this.#form.elements['title'];
        this.#inputTitle.addEventListener('input', () => {
            this.#editor.setHeading(this.#inputTitle.value);
        });
    }

    disconnectedCallback() {}
}

customElements.define('blog-form-component', BlogFormComponent);



/* IMPORT: /js/models/blog/blog-post.dto.model.js */




/* IMPORT: /js/services/blog-post.service.js */




/* IMPORT: /js/custom-elements/date-time.element.js */




/* IMPORT: /js/utilities/emitter.js */



class BlogEditorComponent extends HTMLElement {
    /** @type {Listener} */ #changeListener;
    /** @type {Listener} */ #validationListener;
    #isChanged = false;
    #isValid = false;

    /** @type {DateTimeElement} */ #modifiedOn;
    /** @type {DateTimeElement} */ #saveTime;

    /** @type {BlogFormComponent} */ #blogForm;

    /** @type {HTMLButtonElement} */ #btnCancel;
    /** @type {HTMLButtonElement} */ #btnSave;
    /** @type {HTMLButtonElement} */ #btnPublish;

    constructor() { super(); }

    connectedCallback() {
        this.#blogForm = this.querySelector('#blog-editor__editor');

        const buttons = this.querySelector('edit-buttons');
        this.#btnCancel = buttons.querySelector('#blog-editor__btn-cancel');
        this.#btnPublish = buttons.querySelector('#blog-editor__btn-publish');
        this.#btnSave = buttons.querySelector('#blog-editor__btn-save');

        this.#modifiedOn = this.querySelector('.modified-on');
        this.#saveTime = buttons.querySelector('[save-time]');

        this.#btnCancel.addEventListener('click', event => {
            event.preventDefault();
            this.#onCancel();
        });

        this.#btnPublish?.addEventListener('click', event => {
            event.preventDefault();
            this.#onPublish();
        });

        this.#blogForm.onSubmit(event => {
            event.preventDefault();
            this.#onSave();
        });

        this.#changeListener = this.#blogForm.isChanged.subscribe({
            next: changed => {
                this.#isChanged = changed;
                this.#btnSave.disabled = !changed || !this.#isValid;
            }
        }, { getCurrent: true, getUnchanged: true });

        this.#validationListener = this.#blogForm.isValid.subscribe({
            next: valid => {
                this.#isValid = valid;

                if (this.#btnPublish)
                    this.#btnPublish.disabled = !valid;

                this.#btnSave.disabled = !valid || !this.#isChanged;
            }
        }, { getCurrent: true, getUnchanged: true });

        if (this.#btnPublish) {
            this.#blogForm.isScheduled.subscribe({
                next: scheduled => {
                    this.#btnPublish.textContent = scheduled
                        ? this.#btnPublish.dataset.contentSchedule
                        : this.#btnPublish.dataset.contentPublish;
                }
            }, { getCurrent: true });
        }

        this.#blogForm.onLoaded(() => {
            if (this.#btnPublish)
                this.#btnPublish.disabled = false;

            this.#btnCancel.disabled = false;
        });
    }

    disconnectedCallback() {}

    #onCancel() {
        if (this.#blogForm.isPublished)
            window.location.assign(this.#blogForm.publishedPath);
        else
            window.location.assign('/');
    }

    #onPublish() {
        this.#btnPublish.disabled = true;
        this.#btnPublish.toggleAttribute('btn-loading', true);
        this.#btnSave.disabled = true;

        const draftDTO = new BlogPostDTO(this.#blogForm.getFormData());

        if (draftDTO.scheduledOn)
            this.#schedulePost(draftDTO);
        else
            this.#publishPost(draftDTO);
    }

    #onSave() {
        this.#btnSave.disabled = true;
        this.#btnSave.toggleAttribute('btn-loading', true);

        if (this.#btnPublish)
            this.#btnPublish.disabled = true;

        const postDTO = new BlogPostDTO(this.#blogForm.getFormData());

        if (this.#blogForm.isPublished)
            this.#updateBlogPost(postDTO);
        else
            this.#updateDraft(postDTO);
    }

    /** @param {BlogPostDTO} draftDTO  */
    #publishPost(draftDTO) {
        blogPostService.publishDraft(draftDTO,
            value => {
                this.#btnPublish.removeAttribute('btn-loading');
                
                // TODO: Post published notification

                setTimeout(() => window.location.assign('/'), 2000);
            },
            errors => {
                if (this.#blogForm.error(errors)) {
                    // TODO: Incorrect input notification
                }
                else {
                    // TODO: Errors string content notification
                }
                this.#btnPublish.removeAttribute('btn-loading');
            }
        );
    }

    /** @param {BlogPostDTO} draftDTO  */
    #schedulePost(draftDTO) {
        blogPostService.scheduleDraft(draftDTO,
            value => {
                this.#btnPublish.removeAttribute('btn-loading');
                
                // TODO: Post scheduled notification

                setTimeout(() => window.location.assign('/'), 2000);
            },
            errors => {
                if (this.#blogForm.error(errors)) {
                    // TODO: Incorrect input notification
                }
                else {
                    // TODO: Errors string content notification
                }
                this.#btnPublish.removeAttribute('btn-loading');
            }
        );
    }

    /** @param {BlogPostDTO} blogPostDTO  */
    #updateBlogPost(blogPostDTO) {
        blogPostService.updateBlogPost(blogPostDTO,
            value => {
                this.#changeListener.pause();
                this.#validationListener.pause();
                this.#blogForm.updateForm(value);

                // TODO: Post updated notification

                const saveTime = value.modifiedOn ?? value.createdOn;
                this.#updateSaveTime(saveTime);
                this.#saveTime.parentElement.removeAttribute('hidden');

                this.#btnSave.removeAttribute('btn-loading');
                if (this.#btnPublish)
                    this.#btnPublish.disabled = false;
                setTimeout(() => {
                    this.#changeListener.unpause();
                    this.#validationListener.unpause();
                }, 500);
            },
            errors => {
                if (this.#blogForm.error(errors)) {
                    // TODO: Incorrect input notification
                }
                else {
                    // TODO: Errors string content notification
                }
                this.#btnSave.removeAttribute('btn-loading');
            }
        );

    }

    /** @param {BlogPostDTO} draftDTO  */
    #updateDraft(draftDTO) {
        blogPostService.saveDraft(draftDTO,
            value => {
                this.#changeListener.pause();
                this.#validationListener.pause();
                this.#blogForm.updateForm(value);

                // TODO: Draft updated notification

                const saveTime = value.modifiedOn ?? value.createdOn;
                this.#updateSaveTime(saveTime);
                this.#saveTime.parentElement.removeAttribute('hidden');

                this.#btnSave.removeAttribute('btn-loading');
                if (this.#btnPublish)
                    this.#btnPublish.disabled = false;
                setTimeout(() => {
                    this.#changeListener.unpause();
                    this.#validationListener.unpause();
                }, 500);
            },
            errors => {
                if (this.#blogForm.error(errors)) {
                    // TODO: Incorrect input notification
                }
                else {
                    // TODO: Errors string content notification
                }
                this.#btnSave.removeAttribute('btn-loading');
            }
        );
        
    }

    /** @param {Date} saveTime  */
    #updateSaveTime(saveTime) {
        this.#modifiedOn?.setDateTime(saveTime);
        this.#saveTime.setDateTime(saveTime);
    }
}

customElements.define('blog-editor-component', BlogEditorComponent);


/* IMPORT: ./components/blog/blog-form-component.js */




/* IMPORT: ./components/blog/blog-head-component.js */

class BlogHeadComponent extends HTMLElement {
    #active = false;

    /** @type {HTMLButtonElement} */ #btnAddPost;
    /** @type {HTMLElement} */ #content;

    constructor() { super(); }

    connectedCallback() {
        this.#btnAddPost = this.querySelector('[btn-add-post]');

        this.#content = this.querySelector('blog-head-content');

        this.#btnAddPost.addEventListener('click', () => this.#toggleMode());
    }

    disconnectedCallback() {}

    #toggleMode() {
        const active = !this.#active;
        const button = this.#btnAddPost;

        button.ariaPressed = `${active}`;
        button.classList.toggle('btn-primary', !active);
        button.classList.toggle('btn-secondary', active);
        button.classList.toggle('active', active);

        button.title = active
            ? button.dataset.titleActive
            : button.dataset.titleInactive;

        this.#content.hidden = !active;

        this.#active = active;
    }
}

customElements.define('blog-head-component', BlogHeadComponent);


/* IMPORT: ./components/admin/blog-post-administration-component.js */



/* IMPORT: /js/components/page-selector-component.js */



/* IMPORT: /js/models/pagination.model.js */



class PageSelectorComponent extends HTMLElement {
    static PAGE_CHANGE_DELAY = 1000;

    #baseRoute;
    #data;
    #startPage;
    #pageChangeId = 0;

    /** @type {PageLists} */ #lists = {};
    /** @type {PageLinks} */ #links = {};

    /** @type {(data: Pagination) => void} */ #onDataUpdate;
    /** @type {onPageChange} */ #onPageChange;

    constructor() {
        super();

        this.#baseRoute = this.getAttribute('base-route');

        const data = this.dataset.csv.split(',');
        this.#startPage = Number(data[0]);

        this.#data = new Pagination({
            page: this.#startPage,
            pageSize: Number(data[1]),
            offset: Number(data[2]),
            itemCount: Number(data[3]),
            pageCount: Number(data[4])

        });
    }

    connectedCallback() {
        const navList = this.querySelector('[page-nav]');
        const pageList = navList.querySelector('[page-list]');

        this.#lists.nav = navList;
        this.#lists.pages = pageList;

        this.#links.first = navList.querySelector('[page-first]');
        this.#links.prev = navList.querySelector('[page-prev]');
        this.#links.next = navList.querySelector('[page-next]');
        this.#links.last = navList.querySelector('[page-last]');
        this.#links.active = pageList.querySelector('.active');

        this.#links.first.addEventListener('click', event => {
            event.preventDefault();
            this.#gotoPage(Number(this.#links.first.getAttribute('target-page')));
            return false;
        });

        this.#links.prev.addEventListener('click', event => {
            event.preventDefault();
            this.#gotoNeighboringPage(false);
            return false;
        });

        this.#links.next.addEventListener('click', event => {
            event.preventDefault();
            this.#gotoNeighboringPage(true);
            return false;
        });

        this.#links.last.addEventListener('click', event => {
            event.preventDefault();
            this.#gotoPage(Number(this.#links.last.getAttribute('target-page')));
            return false;
        });

        for (const { firstElementChild: link } of this.#lists.pages.children) {
            link.addEventListener('click', event => {
                event.preventDefault();
                this.#gotoPage(Number(link.getAttribute('target-page')));
                return false;
            });
        }

        window.addEventListener('popstate', event => {
            const page = event.state ?? this.#startPage;

            if (page !== this.#data.page)
                this.#gotoPage(page, false);
        });

    }

    disconnectedCallback() {}

    getData() {
        return new Pagination(this.#data);
    }

    /**
     * @param {Pagination} value 
     * @param {boolean} doUpdateHistory 
     */
    setData(value, doUpdateHistory = true) {
        const page = value.page;

        if (doUpdateHistory)
            history.pushState(page, null, `${this.#baseRoute}/${page}`);

        const isNewPage = page !== this.#data.page;
        const hasNewPageCount = value.pageCount !== this.#data.pageCount;
        this.#data = new Pagination(value);

        if (isNewPage || hasNewPageCount)
            this.#refreshPageList();

        this.#onDataUpdate?.call(this, this.getData());
    }

    /** Lets the page using the page selector component update itself in response to a pagination data update
     * @param {(data: Pagination) => void} callbackFn 
    */
    set onDataUpdate(callbackFn) {
        if (typeof callbackFn !== 'function')
            throw new Error('onDataUpdate argument is not a function');
        
        this.#onDataUpdate = callbackFn;
    }

    /** @param {onPageChange} callbackFn  */
    set onPageChange(callbackFn) {
        if (typeof callbackFn !== 'function')
            throw new Error('onPageChange argument is not a function');

        this.#onPageChange = callbackFn;
    }

    /**
     * @param {number} page 
     * @returns {HTMLLIElement}
     */
    #createPageListItem(page) {
        const a = document.createElement('a');

        a.href = `${this.#baseRoute}/${page}`;
        a.setAttribute('onclick', 'return false;');
        a.title = `Page ${page}`;
        a.setAttribute('target-page', `${page}`);
        a.classList.add('page-selector__link');
        a.textContent = `${page}`;
        a.addEventListener('click', event => {
            event.preventDefault();
            this.#gotoPage(page);
            return false;
        });

        const li = document.createElement('li');
        li.appendChild(a);

        return li;
    }

    /**
     * @param {HTMLLIElement} listItem 
     * @returns {number}
     */
    #getPageNumber(listItem) {
        return Number(listItem.firstElementChild.getAttribute('target-page'));
    }

    /** @param {boolean} directionForward  */
    #gotoNeighboringPage(directionForward) {
        clearTimeout(this.#pageChangeId);

        const neighbor = directionForward
            ? this.#links.active.parentElement.nextElementSibling
            : this.#links.active.parentElement.previousElementSibling;

        if (!neighbor)
            return false;

        const newActive = neighbor.firstElementChild;
        const targetPage = Number(newActive.getAttribute('target-page'));
        const pageCount = this.#data.pageCount;

        this.#toggleLinksDisabledStatus(targetPage, pageCount);

        this.#links.active.classList.remove('active');
        newActive.classList.add('active');
        const isCentered = pageCount >= 5 && this.#lists.pages.children.item(2).firstElementChild === this.#links.active;
        this.#links.active = newActive;

        if (directionForward) {
            const highestValue = this.#getPageNumber(this.#lists.pages.lastElementChild);

            if (highestValue < pageCount && isCentered) {
                this.#lists.pages.append(
                    this.#createPageListItem(highestValue + 1)
                );
                this.#lists.pages.firstElementChild();
            }
        }
        else {
            const lowestValue = this.#getPageNumber(this.#lists.pages.firstElementChild);

            if (lowestValue > 1 && isCentered) {
                this.#lists.pages.prepend(
                    this.#createPageListItem(lowestValue - 1)
                );
                this.#lists.pages.lastElementChild.remove();
            }
        }

        this.#pageChangeId = setTimeout(
            () => this.#onPageChange?.call(this, targetPage),
            PageSelectorComponent.PAGE_CHANGE_DELAY
        );
    }

    /**
     * @param {number} targetPage 
     * @param {boolean} doUpdateHistory 
     */
    async #gotoPage(targetPage, doUpdateHistory = true) {
        clearTimeout(this.#pageChangeId);
        this.#lists.nav.toggleAttribute('disabled', true);
        
        await this.#scrollPageList(targetPage);

        this.#toggleLinksDisabledStatus(targetPage, this.#data.pageCount);

        this.#onPageChange?.call(this, targetPage, doUpdateHistory,
            () => this.#lists.nav.removeAttribute('disabled')
        );
    }

    async #refreshPageList() {
        const currentPage = this.#data.page;
        const pageCount = this.#data.pageCount;
        const pageSet = new Set([ currentPage ]);

        for (let pageSteps = 1; pageSteps < 5; pageSteps++) {
            let oldSize = pageSet.size;

            let previousPage = Math.max(currentPage - pageSteps, 1);
            pageSet.add(previousPage);

            let nextPage = Math.min(currentPage + pageSteps, pageCount);
            pageSet.add(nextPage);

            const newSize = pageSet.size;
            if (newSize === oldSize || newSize >= 5)
                break;
        }

        const pages = Array.from(pageSet);
        pages.sort();

        const pageListItems = [];
        for (const page of pages) {
            const newItem = this.#createPageListItem(page);
            pageListItems.push(newItem);

            if (page === currentPage) {
                this.#links.active = newItem.firstElementChild;
                this.#links.active.classList.add('active');
            }
        }

        this.#lists.pages.replaceChildren(...pageListItems);
    }

    /**
     * @param {number} targetPage 
     * @param {number} startPage 
     * @returns {Promise<void>}
     */
    async #scrollPageList(targetPage) {
        const startPage = Number(this.#links.active.getAttribute('target-page'));

        if (targetPage === startPage)
            return;

        const delayFor = (ms) => new Promise(res => setTimeout(res, ms));
        const time = Math.ceil(1000 / Math.abs(targetPage - startPage));

        const scrollForward = targetPage > startPage;
        const pageList = this.#lists.pages;
        const pageCount = this.#data.pageCount;

        let currentPage = startPage;

        while (
            (scrollForward && currentPage < targetPage)
            ||
            (!scrollForward && currentPage > targetPage)
        ) {
            if (currentPage !== startPage)
                await delayFor(time);

            this.#links.active.classList.remove('active');

            if (scrollForward) {
                this.#links.active = this.#links.active.parentElement.nextElementSibling.firstElementChild;
                currentPage++;
            }
            else {
                this.#links.active = this.#links.active.parentElement.previousElementSibling.firstElementChild;
                currentPage--;
            }

            this.#links.active.classList.add('active');

            if (pageCount < 6)
                continue;

            const middlePageNumber = this.#getPageNumber(pageList.children.item(2));

            if (middlePageNumber === currentPage || scrollForward === currentPage < middlePageNumber)
                continue;

            const edgeNumber = this.#getPageNumber(
                scrollForward ? pageList.lastElementChild : pageList.firstElementChild
            );

            if (edgeNumber === (scrollForward ? pageCount : 1))
                continue;

            if (scrollForward) {
                pageList.append(this.#createPageListItem(edgeNumber + 1));
                pageList.firstElementChild.remove();
            }
            else {
                pageList.prepend(this.#createPageListItem(edgeNumber - 1));
                pageList.lastElementChild.remove();
            }
        }
    }

    /**
     *  @param {number} targetPage 
     *  @param {number} pageCount 
     */
    #toggleLinksDisabledStatus(targetPage, pageCount) {
        this.#links.first.toggleAttribute('disabled', targetPage < 3);
        this.#links.prev.toggleAttribute('disabled', targetPage === 1);
        this.#links.next.toggleAttribute('disabled', targetPage === pageCount);
        this.#links.last.toggleAttribute('disabled', targetPage > pageCount - 2);
    }
}

customElements.define('page-selector-component', PageSelectorComponent);

/**
 * @typedef PageLists
 * @type {object}
 * @property {HTMLUListElement} nav
 * @property {HTMLUListElement} pages
 */

/**
 * @typedef PageLinks
 * @type {object}
 * @property {HTMLAnchorElement} active
 * @property {HTMLAnchorElement} first
 * @property {HTMLAnchorElement} prev
 * @property {HTMLAnchorElement} next
 * @property {HTMLAnchorElement} last
 */

/**
 * @callback onPageChange
 * @param {number} page
 * @param {boolean} doUpdateHistory
 * @param {() => void} next
 * @returns {void}
 */


/* IMPORT: /js/components/page-stats-component.js */

class PageStatsComponent extends HTMLElement {
    /** @type {HTMLElement} */ #itemsStart;
    /** @type {HTMLElement} */ #itemsEnd;
    /** @type {HTMLElement} */ #itemsTotal;

    constructor() { super(); }

    get start() { return Number(this.#itemsStart.textContent); }
    get end() { return Number(this.#itemsEnd.textContent); }
    get total() { return Number(this.#itemsTotal.textContent); }

    /** @param {number} start  */
    set #start(start) { this.#itemsStart.textContent = `${start}`; }
    /** @param {number} end  */
    set #end(end) { this.#itemsEnd.textContent = `${end}`; }
    /** @param {number} total  */
    set #total(total) { this.#itemsTotal.textContent = `${total}`; }

    connectedCallback() {
        this.#itemsStart = this.querySelector('items-start');
        this.#itemsEnd = this.querySelector('items-end');
        this.#itemsTotal = this.querySelector('items-total');
    }

    disconnectedCallback() {}

    /**
     * @param {Pagination} paginationData 
     * @param {number} itemCount The number of items on the current page
     */
    updateStats(paginationData, itemCount) {
        this.#start = paginationData.offset + 1;
        this.#end = paginationData.offset + itemCount;
        this.#total = paginationData.itemCount;
    }
}

customElements.define('page-stats-component', PageStatsComponent);



/* IMPORT: /js/constants/markup-constants.js */




/* IMPORT: /js/components/admin/blog-post-item-component.js */



/* IMPORT: /js/models/blog/blog-post.model.js */




/* IMPORT: /js/services/blog-post.service.js */




/* IMPORT: /js/utilities/format-date.utility.js */



class BlogPostItemComponent extends HTMLElement {
    /** @type {boolean} */ #isSetup = false;
    /** @type {number} */ #id;
    /** @type {NodeListOf<HTMLButtonElement>} */ #buttons;

    /** @type {((id: number) => void)?} */ #ondelete;
    /** @type {((id: number) => void)?} */ #onupdate;

    /** @param {((id: number) => void)?} callbackFn  */
    set ondelete(callbackFn) { this.#ondelete = callbackFn; }
    /** @param {((id: number) => void)?} callbackFn  */
    set onupdate(callbackFn) { this.#onupdate = callbackFn; }

    constructor() { super(); }

    connectedCallback() {
        this.#id = Number(this.dataset.id);
        this.#buttons = this.querySelectorAll('[post-action]');

        this.#assignButtonActions();
    }

    disconnectedCallback() {}

    /** @param {BlogPost} blogPost  */
    setup(blogPost) {
        if (this.#isSetup)
            return false;

        if (!blogPost || !blogPost.id) {
            console.error('No blog post data provided');
            return false;
        }

        this.#id = blogPost.id;
        this.dataset.id = this.#id;

        const link = this.querySelector('a');
        link.href += this.#id;
        link.prepend(blogPost.title);

        const description = this.querySelector('[class$="__description"');
        description.textContent = blogPost.description;

        for (const button of this.#buttons) {
            const postAction = button.getAttribute('post-action');

            switch (postAction) {
                case 'publish':
                    if (blogPost.publishedOn) {
                        const title = button.nextElementSibling?.querySelector('title');
                        if (title)
                            title.textContent += formatDate(blogPost.publishedOn);
                        button.remove();
                    }
                    else
                        button.nextElementSibling?.remove();
                    continue;

                case 'hide':
                    if (blogPost.isHidden)
                        button.parentElement.remove();
                    continue;

                case 'pin':
                    if (blogPost.isPinned)
                        button.parentElement.remove();
                    continue;

                case 'unhide':
                    if (!blogPost.isHidden)
                        button.parentElement.remove();
                    continue;

                case 'unpin':
                    if (!blogPost.isPinned)
                        button.parentElement.remove();
                    continue;
            }
        }

        this.#buttons = this.querySelectorAll('[post-action]');
        this.#assignButtonActions();
        this.#isSetup = true;
        return true;
    }

    #assignButtonActions() {
        if (!this.#id)
            return;

        const postId = this.#id;
        const buttons = this.#buttons;

        for (const button of buttons) {
            switch (button.getAttribute('post-action')) {
                case 'delete':
                    // TODO: Use a modal web component instead of confirm()
                    button.addEventListener('click', () => {
                        const message = button.dataset.prompt ?? 'Permanently delete this post?';

                        if (confirm(message)) {
                            button.toggleAttribute('btn-loading', true);
                            blogPostService.deleteBlogPost(postId,
                                next => {
                                    // TODO: Success notification
                                    button.toggleAttribute('btn-loading', false);
                                    this.#ondelete?.call(this);
                                },
                                error => {
                                    // TODO: Error notification
                                    button.toggleAttribute('btn-loading', false);
                                }
                            );
                        }
                    });
                    continue;

                case 'hide':
                    button.addEventListener('click', () => {
                        button.toggleAttribute('btn-loading', true);
                        blogPostService.hideBlogPost(postId,
                            () => {
                                // TODO: Success notification
                                button.toggleAttribute('btn-loading', false);
                                this.#onupdate?.call(this);
                            },
                            error => {
                                // TODO: Error notification
                                button.toggleAttribute('btn-loading', false);
                            }
                        );
                    });
                    continue;

                case 'pin':
                    button.addEventListener('click', () => {
                        button.toggleAttribute('btn-loading', true);
                        blogPostService.pinBlogPost(postId,
                            () => {
                                // TODO: Success notification
                                button.toggleAttribute('btn-loading', false);
                                this.#onupdate?.call(this);
                            },
                            error => {
                                // TODO: Error notification
                                button.toggleAttribute('btn-loading', false);
                            }
                        );
                    });
                    continue;

                case 'publish':
                    // TODO: Use a modal web component instead of confirm()
                    button.addEventListener('click', () => {
                        const message = button.dataset.prompt ?? 'Publish this post?';
                        
                        if (confirm(message)) {
                            button.toggleAttribute('btn-loading', true);
                            blogPostService.publishBlogPost(postId,
                                () => {
                                    // TODO: Success notification
                                    button.toggleAttribute('btn-loading', false);
                                    this.#onupdate?.call(this);
                                },
                                error => {
                                    // TODO: Error notification
                                    button.toggleAttribute('btn-loading', false);
                                }
                            );
                        }
                    });
                    continue;

                case 'unhide':
                    button.addEventListener('click', () => {
                        button.toggleAttribute('btn-loading', true);
                        blogPostService.unhideBlogPost(postId,
                            () => {
                                // TODO: Success notification
                                button.toggleAttribute('btn-loading', false);
                                this.#onupdate?.call(this);
                            },
                            error => {
                                // TODO: Error notification
                                button.toggleAttribute('btn-loading', false);
                            }
                        );
                    });
                    continue;

                case 'unpin':
                    button.addEventListener('click', () => {
                        button.toggleAttribute('btn-loading', true);
                        blogPostService.unpinBlogPost(postId,
                            () => {
                                // TODO: Success notification
                                button.toggleAttribute('btn-loading', false);
                                this.#onupdate?.call(this);
                            },
                            error => {
                                // TODO: Error notification
                                button.toggleAttribute('btn-loading', false);
                            }
                        );
                    });
                    continue;
            }
        }
    }
}

customElements.define('blog-post-component', BlogPostItemComponent);


/* IMPORT: /js/services/blog-post.service.js */



class BlogPostAdministrationComponent extends HTMLElement {
    /** @type {HTMLFormElement} */ #statusForm;
    /** @type {PageStatsComponent} */ #pageStats;
    /** @type {HTMLUListElement} */ #list;
    /** @type {HTMLTemplateElement} */ #template;
    /** @type {PageSelectorComponent} */ #pageSelector;

    /** @type {{published: '0'|'1'|'2', visibility: '0'|'1'|'2'}} */ #statuses = {};

    constructor() { super(); }

    connectedCallback() {
        this.#statusForm = this.querySelector(`#${this.id}__status-form`);
        this.#pageStats = this.querySelector(customElements.getName(PageStatsComponent));
        this.#list = this.querySelector(`#${this.id}__list`);        
        this.#template = this.querySelector(`#${this.id}__template`);
        this.#pageSelector = this.querySelector(customElements.getName(PageSelectorComponent));

        this.#statusForm.addEventListener('change', event => {
            this.#statuses[event.target.name] = event.target.value;

            this.#loadPageContent();
        });

        const pageNumber = this.#pageSelector.getData().page;
        /** @type {NodeListOf<BlogPostItemComponent>} */
        const blogPostComponents = this.#list.querySelectorAll(customElements.getName(BlogPostItemComponent));
        blogPostComponents.forEach(component => {
            component.ondelete = (_) => {
                this.#loadPageContent(pageNumber, false);
            };
            component.onupdate = (_) => {
                this.#loadPageContent(pageNumber, false);
            };
        });

        this.#pageSelector.onDataUpdate = data => {
            this.#pageStats.updateStats(data, this.#list.childElementCount);
        };

        this.#pageSelector.onPageChange = (page, doUpdateHistory = true, next = undefined) => {
            this.#list.innerHTML = `<li>${MarkupConstants.loadingSpinner}</li>`;
            this.#loadPageContent(page, doUpdateHistory, next);
        }
    }

    disconnectedCallback() {}

    /**
     * @param {number} page 
     * @param {boolean} doUpdateHistory
     * @param {() =>  void} next 
     */
    #loadPageContent(page = this.#pageSelector.getData().page, doUpdateHistory = true, next = undefined) {
        blogPostService.getBlogPostsAdminData(page, this.#pageSelector.getData().pageSize, this.#statuses,
            (blogPosts, paginationData) => {
                const templateItems = blogPosts.map(_ => this.#template.content.cloneNode(true));
                this.#list.replaceChildren(...templateItems);

                /** @type {NodeListOf<BlogPostItemComponent>} */
                const blogPostComponents = this.#list.querySelectorAll(customElements.getName(BlogPostItemComponent));
                blogPostComponents.forEach((component, index) => {
                    component.setup(blogPosts[index]);
                    component.ondelete = (_) => {
                        this.#loadPageContent(page, false);
                    };
                    component.onupdate = (_) => {
                        this.#loadPageContent(page, false);
                    };
                });

                this.#pageSelector.setData(paginationData, doUpdateHistory);
                next?.call(this);
            }
        );
    }
}

customElements.define('blog-post-administration-component', BlogPostAdministrationComponent);



/* IMPORT: ./components/admin/blog-post-item-component.js */




/* IMPORT: ./components/blog/blog-view-component.js */



/* IMPORT: /js/services/blog-post.service.js */




/* IMPORT: /js/components/blog/blog-post-preview-component.js */



/* IMPORT: /js/models/blog/blog-post.model.js */




/* IMPORT: /js/utilities/format-date.utility.js */



class BlogPostPreviewComponent extends HTMLElement {
    #isSetup = false;
    /** @type {number} */ #id;
    /** @type {NodeListOf<HTMLButtonElement} */ #buttons;

    /** @type {((id: number) => void)?} */ #ondelete;
    /** @type {((id: number) => void)?} */ #onupdate;

    /** @param {((id: number) => void)?} callbackFn  */
    set ondelete(callbackFn) { this.#ondelete = callbackFn; }
    /** @param {((id: number) => void)?} callbackFn  */
    set onupdate(callbackFn) { this.#onupdate = callbackFn; }

    constructor() { super(); }

    connectedCallback() {
        this.#id = Number(this.dataset.id);
        this.#buttons = this.querySelectorAll('[post-action]');

        this.#assignButtonActions();
    }

    disconnectedCallback() {}

    /** 
     * @param {BlogPost} blogPost 
     * @param {boolean} hasEditingPermissions
     */
    setup(blogPost, hasEditingPermissions) {
        if (this.#isSetup)
            return false;

        if (!blogPost || !blogPost.id) {
            console.error('No blog post data provided');
            return false;
        }

        this.#id = blogPost.id;
        this.dataset.id = this.#id;

        const article = this.querySelector('article');
        article.classList.toggle('post-pinned', blogPost.isPinned);

        /** @type {HTMLAnchorElement} */
        const titleLink = this.querySelector('[post-title]');
        titleLink.textContent = blogPost.title;
        titleLink.href += blogPost.permalink;

        const publishedOn = this.querySelector('.created-on');
        let dateString = formatDate(blogPost.publishedOn);
        publishedOn.textContent = dateString;
        publishedOn.setAttribute('date-string', dateString);
        publishedOn.title = dateString;

        const modifiedOn = this.querySelector('.modified-on');
        if (blogPost.modifiedOn) {
            dateString = formatDate(blogPost.modifiedOn);
            modifiedOn.textContent = dateString;
            modifiedOn.setAttribute('date-string', dateString);
            modifiedOn.title = dateString;
        }
        else
            modifiedOn?.parentElement?.remove();

        const toolbar = this.querySelector('article-toolbar');
        toolbar.toggleAttribute('hidden', !hasEditingPermissions);

        /** @type {HTMLAnchorElement} */
        const editLink = toolbar.querySelector('[post-edit]');
        editLink.href += this.#id;

        this.querySelector('article-content').innerHTML = blogPost.contentShort;

        this.#assignButtonActions();
        this.#isSetup = true;
        return true;
    }

    #assignButtonActions() {
        if (!this.#id)
            return;

        const postId = this.#id;
        const buttons = this.#buttons;

        for (const button of buttons) {
            switch (button.getAttribute('post-action')) {
                case 'delete':
                    // TODO: Use a modal web component instead of confirm()
                    button.addEventListener('click', () => {
                        const message = button.dataset.prompt ?? 'Permanently delete this post?';

                        if (confirm(message)) {
                            button.parentElement.toggleAttribute('hidden', true);
                            blogPostService.deleteBlogPost(postId,
                                next => {
                                    // TODO: Success notification
                                    this.#ondelete?.call(this);
                                },
                                error => {
                                    // TODO: Error notification
                                    button.parentElement.removeAttribute('hidden');
                                }
                            );
                        }
                    });
                    continue;

                case 'hide':
                    button.addEventListener('click', () => {
                        button.parentElement.toggleAttribute('hidden', true);
                        blogPostService.hideBlogPost(postId,
                            () => {
                                // TODO: Success notification
                                this.#onupdate?.call(this);
                            },
                            error => {
                                // TODO: Error notification
                                button.parentElement.removeAttribute('hidden');
                            }
                        );
                    });
                    continue;

                case 'pin':
                    button.addEventListener('click', () => {
                        button.parentElement.toggleAttribute('hidden', true);
                        blogPostService.pinBlogPost(postId,
                            () => {
                                // TODO: Success notification
                                this.#onupdate?.call(this);
                            },
                            error => {
                                // TODO: Error notification
                                button.parentElement.removeAttribute('hidden');
                            }
                        );
                    });
                    continue;

                case 'unpin':
                    button.addEventListener('click', () => {
                        button.parentElement.toggleAttribute('hidden', true);
                        blogPostService.unpinBlogPost(postId,
                            () => {
                                // TODO: Success notification
                                this.#onupdate?.call(this);
                            },
                            error => {
                                // TODO: Error notification
                                button.parentElement.removeAttribute('hidden');
                            }
                        );
                    });
                    continue;
            }
        }
    }
}

customElements.define('blog-post-short-component', BlogPostPreviewComponent);



/* IMPORT: /js/constants/markup-constants.js */




/* IMPORT: /js/components/page-selector-component.js */




/* IMPORT: /js/components/page-stats-component.js */




/* IMPORT: /js/services/session.service.js */




/* IMPORT: /js/enums/user-role.enum.js */



class BlogViewComponent extends HTMLElement {
    #editingPermissions = false;

    /** @type {PageStatsComponent} */ #pageStats;
    /** @type {HTMLElement} */ #blogPosts;
    /**@type {PageSelectorComponent} */ #pageSelector;
    /** @type {HTMLTemplateElement} */ #template;

    constructor() {
        super();
    }

    connectedCallback() {
        sessionService.user.subscribe({
            next: user => {
                // TODO: Proper permission checks
                const editingPermissions = user && (user.role === UserRole.Administrator || user.role === UserRole.Contributor);
                this.#editingPermissions = editingPermissions;

                this.querySelectorAll('article-toolbar').forEach(toolbar => toolbar.toggleAttribute('hidden', !editingPermissions));
            }
        }, { getCurrent: true });

        this.#pageStats = this.querySelector(customElements.getName(PageStatsComponent));

        this.#blogPosts = this.querySelector('blog-posts');
        this.#template = this.querySelector('template');

        this.#pageSelector = this.querySelector(customElements.getName(PageSelectorComponent));

        const pageNumber = this.#pageSelector.getData().page;
        /** @type {NodeListOf<BlogPostPreviewComponent>} */
        const blogPostShortComponents = this.#blogPosts.querySelectorAll(customElements.getName(BlogPostPreviewComponent));
        blogPostShortComponents.forEach(component => {
            component.ondelete = (_) => {
                this.#loadPageContent(pageNumber, false);
            };
            component.onupdate = (_) => {
                this.#loadPageContent(pageNumber, false);
            };
        });

        this.#pageSelector.onDataUpdate = data =>  {
            this.#pageStats.updateStats(data, this.#blogPosts.childElementCount);
        };

        this.#pageSelector.onPageChange = (page, doUpdateHistory = true, next = undefined) => {
            this.#blogPosts.innerHTML = MarkupConstants.loadingSpinner;

            this.#loadPageContent(page, doUpdateHistory, next);
        };

        blogPostService.subscription.subscribe({
            next: newBlogPost => {
                const paginationData = this.#pageSelector.getData();
                paginationData.itemCount++;

                if (paginationData.page !== 1) {
                    paginationData.offset++;
                    this.#pageSelector.setData(paginationData, false);
                    return;
                }
                
                this.#blogPosts.prepend(this.#template.content.cloneNode(true));
                /** @type {BlogPostPreviewComponent} */
                const blogPostShortComponent = this.#blogPosts.firstElementChild;
                blogPostShortComponent.setup(newBlogPost);

                if (this.#blogPosts.childElementCount > paginationData.pageSize) {
                    this.#blogPosts.lastElementChild.remove();
                    paginationData.pageCount = Math.ceil(paginationData.itemCount / paginationData.pageSize);
                }

                this.#pageSelector.setData(paginationData, false);
            }
        });
    }

    disconnectedCallback() {}

    /**
     * @param {number} page 
     * @param {boolean} doUpdateHistory
     * @param {() =>  void} next 
     */
    #loadPageContent(page = this.#pageSelector.getData().page, doUpdateHistory = true, next = undefined) {
        blogPostService.getBlogPosts(page, this.#pageSelector.getData().pageSize,
            (blogPosts, paginationData) => {
                const templateItems = blogPosts.map(_ => this.#template.content.cloneNode(true));
                this.#blogPosts.replaceChildren(...templateItems);

                /** @type {BlogPostPreviewComponent[]} */
                const blogPostShortComponents = Array.from(this.#blogPosts.children);
                blogPostShortComponents.forEach((component, index) => {
                    component.setup(blogPosts[index], this.#editingPermissions);
                    component.ondelete = (_) => {
                        this.#loadPageContent(page, false);
                    };
                    component.onupdate =  (_) => {
                        this.#loadPageContent(page, false);
                    };
                });

                this.#pageSelector.setData(paginationData, doUpdateHistory);
                next?.call(this);
            }
        );
    }
}

customElements.define('blog-view-component', BlogViewComponent);


/* IMPORT: ./components/admin/config-field-component.js */



/* IMPORT: /js/custom-elements/input-errors.element.js */




/* IMPORT: /js/models/configuration.model.js */




/* IMPORT: /js/services/configuration.service.js */



class ConfigFieldComponent extends HTMLElement {
    /** @type {HTMLButtonElement} */ #buttonAdd;
    /** @type {HTMLButtonElement} */ #buttonSave;
    /** @type {HTMLButtonElement} */ #buttonUndo;
    /** @type {HTMLFieldSetElement} */ #fieldset;
    /** @type {HTMLInputElement} */ #input;
    /** @type {InputErrorsElement} */ #inputErrors;

    /** @type {HTMLUListElement} */ #listCSV;
    /** @type {HTMLInputElement[]|undefined} */ #inputsCSV;
    /** @type {HTMLTemplateElement} */ #itemTemplate;

    /** @type {HTMLInputElement} */ #toggleUseDefault;

    /** @type {number} */ #id;
    /** @type {string} */ #name;
    /** @type {string} */ #configType;
    /** @type {boolean} */ #required;

    /** @type {boolean} */ #startingDefaultMode;
    /** @type {boolean} */ #currentDefaultMode;

    /** @type {string} */ #currentValue;
    /** @type {string} */ #defaultValue;
    /** @type {string} */ #startingValue;

    /** @type {Node} */ #startingList;

    /** @type {string} */ #saveEnabledTitle;
    /** @type {string} */ #saveDisabledTitle;
    /** @type {string} */ #undoEnabledTitle;
    /** @type {string} */ #undoDisabledTitle;

    #isValid = true;
    get #hasChangedMode() { return this.#currentDefaultMode !== this.#startingDefaultMode; }
    get #hasChangedValue() { return this.#currentValue !== this.#startingValue; }
    get #hasDefaultValue() { return this.#currentValue === this.#defaultValue; }
    get #hasNewActiveValue() { return !this.#currentDefaultMode && this.#hasChangedValue }

    #saveable = new Emitter(false);
    #undoable = new Emitter(false);

    get name() { return this.#name; }
    get saveable() { return this.#saveable.getValue(); }

    constructor() { super(); }

    connectedCallback() {
        const inputRow = this.querySelector('input-row');
        
        this.#input = inputRow.querySelector('[input-config]');

        const listCSV = this.querySelector('[list-csv]');
        this.#listCSV = listCSV;
        
        if (listCSV) {
            this.#fieldset = this.querySelector('fieldset');
            this.#inputsCSV = Array.from(listCSV.querySelectorAll('[input-csv'));
            this.#buttonAdd = this.#fieldset.querySelector('[btn-add]');
            this.#itemTemplate = this.#fieldset.querySelector('template');
        }

        this.#buttonSave = inputRow.querySelector('[btn-save');
        this.#buttonUndo = inputRow.querySelector('[btn-undo]');

        this.#inputErrors = this.querySelector('input-errors');

        this.#toggleUseDefault = this.querySelector('[toggle-default]');

        this.#setup(!!listCSV);
    }

    disconnectedCallback() {}

    /** @returns {Configuration} */
    getConfiguration() {
        const value = this.#hasNewActiveValue
            ? this.#currentValue
            : null;

        const isInactive = this.#hasChangedMode
            ? this.#currentDefaultMode
            : null;
        
        return new Configuration({
            id: this.#id,
            name: this.#name,
            value: value,
            configType: this.#configType,
            isInactive: isInactive
        });
    }

    /** @param {(status: boolean) => void} callbackFn */
    onSaveableChange(callbackFn) { return this.#saveable.subscribe({ next: callbackFn }); }

    /** @param {Configuration} configuration */
    updateConfiguration(configuration) {
        this.#id = configuration.id;
        const value = configuration.value;
        this.#currentValue = value;
        this.#startingValue = value;

        if (this.#listCSV) {
            this.#input.defaultValue = this.#defaultValue;
            this.#input.value = this.#defaultValue;

            this.#listCSV.textContent = '';
            this.#inputsCSV = [];

            const values = value.split(',').map(v => v.trim());
            for (const csv of values)
                this.#addCSVItem(csv);

            this.#startingList = this.#listCSV.cloneNode(true);
        }
        else {
            this.#input.defaultValue = value;
            this.#input.value = value;
        }

        this.#startingDefaultMode = configuration.isInactive;
    }

    /**
     * @param {string|string[]|InputErrors?} errors 
     */
    updateErrors(errors = null) {
        this.#inputErrors.clear();

        if (!errors)
            return;

        this.#inputErrors.set(errors);
        this.#updateStatus({forceSaveable: false});
    }

    #addCSVItem(inputValue = '') {
        /** @type {DocumentFragment} */
        const fragment = this.#itemTemplate.content.cloneNode(true);
        const input = fragment.querySelector('input');
        input.defaultValue = inputValue;
        if (inputValue.length)
            input.size = inputValue.length;
        this.#listCSV.append(fragment);
        const item = this.#listCSV.lastElementChild;
        this.#setupCSVItem(item, { addInputToList: true });
    }

    #checkValidityCSV() {
        return this.#inputsCSV?.every(input => input.checkValidity())
            && ( !this.#required || !!this.#currentValue.trim() );
    }

    /** @returns {string} */
    #getCSVString() {
        return String.prototype.concat(
            this.#inputsCSV.map(input =>
                input.checkValidity()
                    ? input.value.trim()
                    : `<${input.dataset.errorInvalid}>`
            )
        ).replaceAll(/,\s*/g, ', ');
    }

    async #save() {
        this.#updateStatus({forceSaveable: false, forceUndoable: false});
        this.#buttonSave.setAttribute('btn-loading', 'true');
        this.#inputErrors.clear();

        const config = this.getConfiguration();

        configurationService.saveConfiguration(config,
            response => {
                this.updateConfiguration(response);
                this.#buttonSave.removeAttribute('btn-loading');
            },
            errors => {
                this.updateErrors(errors);
                this.#buttonSave.removeAttribute('btn-loading');
            }
        );
    }

    /** @param {boolean} disabled  */
    #setSaveButtonStatus(disabled) {
        this.#buttonSave.disabled = disabled;

        this.#buttonSave.title = disabled
            ? this.#saveDisabledTitle
            : this.#saveEnabledTitle;
    }

    /** @param {boolean} disabled  */
    #setUndoButtonStatus(disabled) {
        this.#buttonUndo.disabled = disabled;

        this.#buttonUndo.title = disabled
            ? this.#undoDisabledTitle
            : this.#undoEnabledTitle;
    }

    /** @param {boolean} setupCSV  */
    #setup(setupCSV) {
        this.#id = Number(this.#input.dataset.id);
        this.#name = this.#input.name;
        this.#configType = this.#input.dataset.configType;
        this.#required = this.#input.required;

        this.#startingDefaultMode = this.#toggleUseDefault.checked;
        this.#currentDefaultMode = this.#toggleUseDefault.checked;

        this.#startingValue = this.#input.value;
        this.#currentValue = this.#input.value;
        this.#defaultValue = this.#input.dataset.defaultValue;

        this.#saveEnabledTitle = this.#buttonSave.dataset.enabledTitle;
        this.#saveDisabledTitle = this.#buttonSave.dataset.disabledTitle;
        this.#undoEnabledTitle = this.#buttonUndo.dataset.enabledTitle;
        this.#undoDisabledTitle = this.#buttonUndo.dataset.disabledTitle;

        this.#buttonSave.addEventListener('click', () => this.#save());

        this.#saveable.subscribe({ next: (saveable) => { this.#setSaveButtonStatus(!saveable) }});
        this.#undoable.subscribe({ next: (undoable) => { this.#setUndoButtonStatus(!undoable) }})

        if (setupCSV)
            return this.#setupCSV();
        
        this.#input.addEventListener('input', () => {
            this.#currentValue = this.#input.value;
            this.#isValid = this.#input.checkValidity();
            this.#updateStatus();
        });

        this.#buttonUndo.addEventListener('click', () => {
            this.#updateStatus({ forceSaveable: false, forceUndoable: false });

            this.#currentValue = this.#startingValue;
            this.#input.defaultValue = this.#startingValue;
            this.#input.value = this.#currentValue;
            this.#isValid = this.#input.checkValidity();
        });

        this.#toggleUseDefault.addEventListener('change', event => {
            const isDefault = event.currentTarget.checked;

            this.#currentDefaultMode = isDefault;
            
            this.#input.disabled = isDefault;
            this.#input.defaultValue = isDefault
                ? this.#defaultValue
                : this.#startingValue;
            this.#input.value = isDefault
                ? this.#defaultValue
                : this.#currentValue;
            this.#updateStatus();
        });
    }

    #setupCSV() {
        this.#startingList = this.#listCSV.cloneNode(true);

        this.#toggleUseDefault.addEventListener('change', event => {
            const isDefault = event.currentTarget.checked;

            this.#currentDefaultMode = isDefault;

            this.#input.hidden = !isDefault;
            this.#fieldset.hidden = isDefault;
            this.#updateStatus();
        });

        const listItems = this.#listCSV.querySelectorAll('[item-csv]');
        for (const item of listItems) {
            this.#setupCSVItem(item);
        }

        this.#buttonAdd.addEventListener('click', () => {
            this.#addCSVItem();
        });

        this.#buttonUndo.addEventListener('click', () => {
            this.#updateStatus({forceSaveable: false, forceUndoable: false});

            this.#currentValue = this.#startingValue;

            const listClone = this.#startingList.cloneNode(true);
            this.#listCSV.replaceWith(listClone);
            this.#listCSV = listClone;
            this.#inputsCSV = [];

            const listItems = this.#listCSV.querySelectorAll('[item-csv]');
            for (const item of listItems) {
                this.#setupCSVItem(item, { addInputToList: true });
            }

            this.#isValid = this.#checkValidityCSV();
        });
    }

    /**
     * @param {HTMLLIElement} listItem
     * @param {object} [options={}] 
     * @param {boolean} options.addInputToList
     */
    #setupCSVItem(listItem, { addInputToList } = {}) {
        /** @type {HTMLInputElement} */
        const itemInput = listItem.querySelector('[input-csv]');
        /** @type {HTMLButtonElement} */
        const itemButton = listItem.querySelector('[btn-remove]');

        itemInput.addEventListener('input', () => {
            itemInput.size = itemInput.value.length
                ? itemInput.value.length
                : Number(itemInput.dataset.defaultSize);
            
            this.#currentValue = this.#getCSVString();
            this.#isValid = this.#checkValidityCSV();
            this.#updateStatus();
        });

        if (addInputToList)
            this.#inputsCSV.push(itemInput);
        
        itemButton.addEventListener('click', () => {
            this.#inputsCSV = this.#inputsCSV.filter(
                input => input !== itemInput
            );
            listItem.remove();

            this.#currentValue = this.#getCSVString();
            this.#isValid = this.#checkValidityCSV();
            this.#updateStatus();
        });
    }

    /** @param {{ forceSaveable?: boolean, forceUndoable?: boolean}} force */
    #updateStatus({forceSaveable, forceUndoable} = {}) {
        if (typeof forceSaveable === 'boolean')
            this.#saveable.setValue(forceSaveable);
        else {
            const customValueDeactivated = this.#currentDefaultMode && this.#hasChangedMode;
            const nondefaultValueActivated = !this.#currentDefaultMode && this.#hasChangedMode && !this.#hasDefaultValue;

            this.#saveable.setValue(this.#isValid && (
                customValueDeactivated || this.#hasNewActiveValue || nondefaultValueActivated
            ));
        }

        if (typeof forceUndoable === 'boolean')
            this.#undoable.setValue(forceUndoable);
        else
            this.#undoable.setValue(!this.#currentDefaultMode && this.#hasChangedValue);
            
    }
}

customElements.define('config-field-component', ConfigFieldComponent);


/* IMPORT: /js/components/content-editor-component.js */




/* IMPORT: ./components/gallery-manager.js */



/* IMPORT: /js/models/image-gallery/gallery.dto.model.js */




/* IMPORT: /js/models/image-gallery/gallery.model.js */




/* IMPORT: /js/services/image-gallery.service.js */




/* IMPORT: /js/utilities/format-date.utility.js */



class GalleryManagerComponent extends HTMLElement {
    static observedAttributes = [ 'properties-mode' ];

    /** @type {GalleryManagerComponent} */ #self;
    #service;
    /** @type {HTMLElement} */ #insertTarget;

    /** @type {HTMLFieldSetElement} */ #galleryListFieldset;
    /** @type {HTMLElement} */ #galleryList;
    /** @type {HTMLButtonElement} */ #btnInsertGallery;
    /** @type {HTMLButtonElement} */ #btnEditGalleryProperties;

    #managerSelectedGallery;
    /** @type {HTMLElement} */ #includedImagesContainer;
    /** @type {HTMLElement} */ #excludedImagesContainer;
    /** @type {HTMLFieldSetElement} */ #includedImagesFieldset;
    /** @type {HTMLFieldSetElement} */ #excludedImagesFieldset;
    /** @type {HTMLUListElement} */ #includedImagesUL;
    /** @type {HTMLUListElement} */ #excludedImagesUL;
    /** @type {HTMLButtonElement} */ #btnDeleteGallery;
    /** @type {HTMLButtonElement} */ #btnSaveGalleryImages;

    #managerCreateGallery;
    /** @type {HTMLFormElement} */ #galleryPropertiesForm;
    /** @type {HTMLInputElement} */ #inputId;
    /** @type {HTMLInputElement} */ #inputTitle;
    /** @type {HTMLTextAreaElement} */ #inputDescription;
    /** @type {HTMLButtonElement} */ #btnResetGalleryProperties;
    /** @type {HTMLButtonElement} */ #btnCancelGalleryProperties;
    /** @type {HTMLButtonElement} */ #btnSaveGalleryProperties;

    /** @type {HTMLInputElement} */ #currentGallery = null;

    /** @type {HTMLLIElement} */ #dragItem;
    /** @type {HTMLElement} */ #dragTarget;
    #append = false;

    constructor() {
        const component = super();
        this.#self = component;
        this.#service = imageGalleryService;
    }

    /**
     * 
     * @param {string} name 
     * @param {string} _ 
     * @param {string} newValue 
     * @returns 
     */
    attributeChangedCallback(name, _, newValue) {
        if (name !== 'properties-mode')
            return;

        if (!this.#self.hasAttribute(name))
            return;

        switch (newValue) {
            case 'active':
                this.#galleryListFieldset.disabled = true;

                this.#btnInsertGallery.disabled = true;
                this.#btnEditGalleryProperties.disabled = true;

                if (this.#currentGallery) {
                    const data = this.#currentGallery.dataset;
                    this.#inputId.defaultValue = data.galleryId;
                    this.#inputTitle.defaultValue = data.galleryTitle;
                    this.#inputDescription.defaultValue = data.galleryDescription;
                }

                this.#galleryPropertiesForm.reset();

                this.#managerSelectedGallery.toggleAttribute('hidden', true);
                this.#managerCreateGallery.removeAttribute('hidden');
                break;
            
            case 'done':
                this.#currentGallery = null;
                this.#inputId.defaultValue = 0;
                this.#inputTitle.defaultValue = '';
                this.#inputDescription.defaultValue = '';

                this.#managerSelectedGallery.removeAttribute('hidden');
                this.#managerCreateGallery.toggleAttribute('hidden', true);

                this.#galleryListFieldset.disabled = false;
                
                this.#self.removeAttribute('properties-mode');
                break;
        }
    }

    connectedCallback() {
        const self = this.#self;

        if (self.hasAttribute('insert-target'))
            this.#insertTarget = document.querySelector(`#${self.getAttribute('insert-target')}`);

        const galleryListElement = self.querySelector('gallery-list');
        this.#galleryListFieldset = galleryListElement.querySelector('fieldset');
        this.#galleryList = this.#galleryListFieldset.querySelector('ul');
        this.#btnInsertGallery = self.querySelector('[btn-insert-gallery]');
        this.#btnEditGalleryProperties = self.querySelector('[btn-edit]');

        this.#managerSelectedGallery = self.querySelector('manager-selected-gallery');
        this.#includedImagesContainer = this.#managerSelectedGallery.querySelector('images-included');
        this.#excludedImagesContainer = this.#managerSelectedGallery.querySelector('images-excluded');
        this.#includedImagesFieldset = this.#includedImagesContainer.querySelector('fieldset');
        this.#excludedImagesFieldset = this.#excludedImagesContainer.querySelector('fieldset');
        this.#includedImagesUL = this.#includedImagesFieldset.querySelector('ul');
        this.#excludedImagesUL = this.#excludedImagesFieldset.querySelector('ul');
        this.#btnDeleteGallery = this.#managerSelectedGallery.querySelector('[btn-delete-gallery]');
        this.#btnSaveGalleryImages = this.#managerSelectedGallery.querySelector('[btn-save-gallery');

        this.#managerCreateGallery = self.querySelector('manager-create-gallery');
        this.#galleryPropertiesForm = this.#managerCreateGallery.querySelector('form');
        this.#inputId = this.#galleryPropertiesForm.querySelector('[name="id"]');
        this.#inputTitle = this.#galleryPropertiesForm.querySelector(['[name="title"]']);
        this.#inputDescription = this.#galleryPropertiesForm.querySelector('[name="description"]');
        this.#btnResetGalleryProperties = this.#galleryPropertiesForm.querySelector('[type="reset"]');
        this.#btnCancelGalleryProperties = this.#galleryPropertiesForm.querySelector('[btn-cancel-gallery]');
        this.#btnSaveGalleryProperties = this.#galleryPropertiesForm.querySelector('[type="submit"]');

        if (this.#insertTarget)
            this.#btnInsertGallery.removeAttribute('hidden');

        galleryListElement.addEventListener('change', event => {
            if (!event.target.checked)
                return;

            event.stopPropagation();

            this.#btnInsertGallery.disabled = false;
            this.#btnEditGalleryProperties.disabled = false;
            
            const galleryId = Number(event.target.dataset.galleryId);
            this.#renderImageLists(galleryId);
        });

        this.#btnInsertGallery.addEventListener('click', () => this.#insertGallery());

        this.#btnEditGalleryProperties.addEventListener('click', () => {
            this.#currentGallery = this.#galleryList.querySelector(':checked');
            this.#self.setAttribute('properties-mode', 'active');
        });

        this.#btnCancelGalleryProperties.addEventListener('click', () => {
            this.#self.setAttribute('properties-mode', 'done');
        });

        this.#setupDragTargets();

        this.#btnDeleteGallery.addEventListener('click', () => this.#deleteGallery());
        this.#btnSaveGalleryImages.addEventListener('click', () => this.#saveGalleryImages());
        
        this.#galleryPropertiesForm.addEventListener('submit', event => {
            event.preventDefault();

            this.#saveGalleryProperties();
        });

        const inputs = [this.#inputTitle, this.#inputDescription];
        this.#galleryPropertiesForm.addEventListener('reset', () => {
            this.#btnResetGalleryProperties.disabled = true;
            this.#btnResetGalleryProperties.toggleAttribute('hidden', true);
            this.#btnSaveGalleryProperties.disabled = true;
        });
        this.#inputTitle.addEventListener('input', () => {
            this.#setGalleryPropertiesButtonsStatus(inputs);

            if (this.#currentGallery)
                this.#currentGallery.dataset.galleryTitle = this.#inputTitle.value;
        });
        this.#inputDescription.addEventListener('input', () => {
            this.#setGalleryPropertiesButtonsStatus(inputs);

            if (this.#currentGallery)
                this.dataset.galleryDescription = this.#inputDescription.value;
        });

        this.#service.galleries.subscribe({
            next: galleries => this.#updateGalleriesMarkup(galleries),
            nextIndexed: (_, gallery) => this.#updateGalleryMarkup(gallery)
        }, { getCurrent: true });

        this.#galleryListFieldset.disabled = false;
    }

    disconnectedCallback() {}

    async #deleteGallery() {
        this.#btnDeleteGallery.disabled = true;
        this.#btnSaveGalleryImages.disabled = true;
        this.#galleryListFieldset.disabled = true;
        this.#btnInsertGallery.disabled = true;
        this.#btnEditGalleryProperties.disabled = true;

        const galleryId = Number(this.#galleryListFieldset.querySelector(':checked').dataset.galleryId);

        if (!galleryId) throw new Error("Can't find gallery id to delete");

        if (await this.#service.deleteGallery(galleryId)) {
            this.#galleryListFieldset.disabled = false;
        }
    }

    /** @param {HTMLUListElement} list */
    #dropItem(list) {
        this.#dragTarget?.style.removeProperty(this.#append ? 'border-bottom' : 'border-top');

        if (this.#dragItem === this.#dragTarget)
            return;

        if (!this.#append && this.#dragItem === this.#dragTarget?.previousElementSibling)
            return;

        if (this.#append || !this.#dragTarget) {
            list.appendChild(this.#dragItem);
        }
        else {
            list.insertBefore(this.#dragItem, this.#dragTarget);
        }

        this.#btnSaveGalleryImages.disabled = false;
    }

    async #insertGallery() {
        const checked = this.#galleryList.querySelector(':checked');

        if (!checked)
            throw new Error('Insert button clicked with no gallery selected');

        if (!this.#insertTarget)
            throw new Error('No place to insert gallery registered');

        this.#service.getGallery(Number(checked.dataset.galleryId), gallery => {
            if (!gallery)
                throw new Error('Gallery not found');

            const self = this.#self;
            const finishEvent = self.getAttribute('finish-event');
            
            this.#insertTarget.dataset.galleryInsert = JSON.stringify(gallery);
            if (finishEvent) {
                const event = new CustomEvent(finishEvent, { bubbles: true });
                self.dispatchEvent(event);
            }
        });
    }

    /** 
     * @param {Gallery[]} galleries
     * @returns {number|null}
     */
    #renderGalleryList(galleries) {
        const selectedId = this.#galleryList.querySelector(':checked')?.dataset.galleryId;

        this.#btnInsertGallery.disabled = true;
        this.#btnEditGalleryProperties.disabled = true;
        this.#galleryList.textContent = ''; // TODO: Loading spinner animation
        
        const listItems = [];
        let selectedIdExists = false;
        for (const gallery of galleries) {
            const listItem = document.createElement('li');
            listItem.classList.add('manager-list-item');
            listItems.push(listItem);

            const label = document.createElement('label');
            label.classList.add('gallery-title');
            label.title = gallery.title;
            listItem.appendChild(label);

            const input = document.createElement('input');
            input.toggleAttribute('hidden', true);
            input.type = 'radio';
            input.name = 'galleries';
            const data = input.dataset;
            data.galleryId = gallery.id;
            data.galleryTitle = gallery.title;
            data.galleryDescription = gallery.description;
            data.galleryCreatedOn = formatDate(gallery.createdOn);
            data.galleryModifiedOn = formatDate(gallery.modifiedOn);
            label.appendChild(input);

            label.appendChild(document.createTextNode(gallery.title));

            if (selectedId && selectedId === gallery.id) {
                input.checked = true;
                selectedIdExists = true;
                this.#btnInsertGallery.disabled = false;
                this.#btnEditGalleryProperties.disabled = false;
            }
        }

        this.#galleryList.replaceChildren(...listItems);

        if (selectedIdExists)
            return selectedId;

        return null;
    }

    /** @param {number|null} galleryId */
    #renderImageLists(galleryId = null) {
        this.#includedImagesFieldset.disabled = true;
        this.#excludedImagesFieldset.disabled = true;
        this.#btnDeleteGallery.disabled = true;
        this.#btnSaveGalleryImages.disabled = true;

        this.#service.getImages(images => {
            const includedImages = [];
            const excludedImages = new Map();

            for (const image of images) {
                const listItem = document.createElement('li');
                listItem.classList = 'manager-list-item';
                listItem.draggable = !!galleryId;

                const label = document.createElement('label');
                label.classList = 'image-title';
                label.title = image.title;
                listItem.appendChild(label);

                const input = document.createElement('input');
                input.type = 'hidden';
                input.dataset.imageId = image.id;
                label.appendChild(input);
                
                label.appendChild(document.createTextNode(image.title));

                excludedImages.set(image.id, listItem);
            }

            if (!galleryId) {
                this.#includedImagesUL.replaceChildren(...includedImages);
                this.#excludedImagesUL.replaceChildren(...excludedImages.values());
                this.#btnDeleteGallery.disabled = true;
                return;
            }

            this.#service.getGallery(galleryId, gallery => {
                for (const id of gallery.imageIds) {
                    includedImages.push(excludedImages.get(id));
                    excludedImages.delete(id);
                }

                this.#includedImagesUL.replaceChildren(...includedImages);
                this.#excludedImagesUL.replaceChildren(...excludedImages.values());

                this.#includedImagesFieldset.disabled = false;
                this.#excludedImagesFieldset.disabled = false;
                this.#btnDeleteGallery.disabled = !!this.#includedImagesUL.firstElementChild;
            });

            
        });
    }

    async #saveGalleryImages() {
        this.#btnSaveGalleryImages.disabled = true;
        this.#btnDeleteGallery.disabled = true;
        this.#galleryListFieldset.disabled = true;
        this.#includedImagesFieldset.disabled = true;
        this.#excludedImagesFieldset.disabled = true;

        const galleryId = Number(this.#galleryListFieldset.querySelector(':checked').dataset.galleryId);

        const imageIds = Array.from(this.#includedImagesFieldset.querySelectorAll('input'))
            .map(input => Number(input.dataset.imageId));

        if (await this.#service.updateGalleryImages(galleryId, imageIds)) {
            this.#galleryListFieldset.disabled = false;
            this.#includedImagesFieldset.disabled = false;
            this.#excludedImagesFieldset.disabled = false;
        }
    }

    async #saveGalleryProperties() {
        this.#btnResetGalleryProperties.disabled = true;
        this.#btnResetGalleryProperties.toggleAttribute('hidden', true);
        this.#btnCancelGalleryProperties.disabled = true;
        this.#btnSaveGalleryProperties.disabled = true;

        const gallery = new GalleryDTO(new FormData(this.#galleryPropertiesForm));

        if (Number(this.#inputId.value) === 0) {
            if (await this.#service.createGallery(gallery)) {
                this.#self.setAttribute('properties-mode', 'done');
                this.#btnCancelGalleryProperties.disabled = false;
            }
            return;
        }

        if (await this.#service.updateGallery(gallery)) {
            this.#self.setAttribute('properties-mode', 'done');
            this.#btnCancelGalleryProperties.disabled = false;
        }
    }

    /**
     * @param {HTMLInputElement[]} fields 
     */
    #setGalleryPropertiesButtonsStatus(fields) {
        const noChanges = fields.every(field => field.value === field.defaultValue);
        this.#btnResetGalleryProperties.disabled = noChanges;
        this.#btnResetGalleryProperties.toggleAttribute('hidden', noChanges);
        this.#btnSaveGalleryProperties.disabled = noChanges || !!fields.find(field => !field.checkValidity());
    }

    #setupDragTargets() {
        for (const list of [ this.#includedImagesUL, this.#excludedImagesUL ]) {
            list.addEventListener('dragstart', event => {
                event.stopPropagation();
                this.#dragItem = event.target;
            });
        }

        for (const container of [ this.#includedImagesContainer, this.#excludedImagesContainer ]) {
            container.addEventListener('dragenter', event => {
                event.preventDefault();

                if (this.#dragItem.className !== 'manager-list-item')
                    return;

                /** @type {HTMLElement} */
                let target = event.originalTarget;
                let append = false;

                switch (target.localName) {
                    case 'images-included':
                    case 'images-excluded':
                        target = container.querySelector('ul').lastElementChild;
                        append = true;
                        break;

                    case 'label':
                        target = target.parentElement;
                        break;

                    default:
                        target = container.querySelector('ul').firstElementChild;
                        break;
                }

                this.#dragTarget?.style.removeProperty(this.#append ? 'border-bottom' : 'border-top');

                this.#dragTarget = target;
                this.#append = append;

                if (target === this.#dragItem)
                    return;

                if (!append && target?.previousElementSibling === this.#dragItem)
                    return;

                this.#dragTarget?.style.setProperty(this.#append ? 'border-bottom' : 'border-top', '1px solid');
            });

            container.addEventListener('dragover', event => event.preventDefault());

            container.addEventListener('dragleave', event => {
                if (container.contains(event.relatedTarget))
                    return;

                this.#dragTarget?.style.removeProperty(this.#append ? 'border-bottom' : 'border-top');
                this.#dragTarget = null;
                this.#append = false;
            });

            container.addEventListener('drop', () => {
                if (this.#dragItem?.className === 'manager-list-item')
                    this.#dropItem(container.querySelector('ul'));

                this.#dragItem = null;
                this.#dragTarget = null;
                this.#append = false;
                this.#btnDeleteGallery.disabled = !!this.#includedImagesUL.firstElementChild;
            });
        }
    }

    /** @param {Gallery[]} galleries */
    #updateGalleriesMarkup(galleries) {
        const localDate = new Date(this.#self.dataset.modifiedOn);

        if (this.#service.galleryModified <= localDate)
            return;
        
        const galleryId = this.#renderGalleryList(galleries)
        this.#renderImageLists(galleryId);

        this.dataset.modifiedOn = formatDate(this.#service.galleryModified, true);
    }

    /** @param {Gallery} gallery */
    #updateGalleryMarkup(gallery) {
        /** @type {HTMLInputElement} */
        const galleryInput = this.#galleryListFieldset.querySelector(`[data-gallery-id="${gallery.id}"]`);

        if (!galleryInput)
            throw new Error('Updated gallery not found in list');

        const data = galleryInput.dataset;
        data.galleryTitle = gallery.title;
        data.galleryDescription = gallery.description;
        data.galleryCreatedOn = formatDate(gallery.createdOn);
        data.galleryModifiedOn = formatDate(gallery.modifiedOn);

        galleryInput.nextSibling.textContent = gallery.title;
        galleryInput.parentElement.title = gallery.title;

        this.dataset.modifiedOn = formatDate(this.#service.galleryModified, true);

        const checked = this.#galleryListFieldset.querySelector(':checked');
        if (galleryInput !== checked)
            return;

        this.#renderImageLists(gallery.id);
    }
}
customElements.define('gallery-manager-component', GalleryManagerComponent);



/* IMPORT: ./components/image-gallery.js */

class ImageGalleryComponent extends HTMLElement {
    /** @type {ImageGalleryComponent} */
    #self;

    #imageManager;
    #galleryManager;

    #imageUploadButton;
    #cancelUploadButton;

    #galleryCreateButton;
    #galleryCancelButton;
    
    constructor() {
        const component = super();
        this.#self = component;
    }

    connectedCallback() {
        const self = this.#self;

        this.#imageManager = self.querySelector('image-manager-component');
        this.#galleryManager = self.querySelector('gallery-manager-component');

        if (!this.#imageManager || !this.#galleryManager)
            throw new Error(`Image Manager (${!!this.#imageManager}) or Gallery Manager (${!!this.#galleryManager}) not found in Image Gallery`);

        const finishEvent = self.getAttribute('finish-event');
        if (finishEvent) {
            this.#imageManager.setAttribute('finish-event', finishEvent);
            this.#galleryManager.setAttribute('finish-event', finishEvent);
        }

        this.#imageUploadButton = self.querySelector('[btn-image-upload');
        this.#cancelUploadButton = self.querySelector('[btn-cancel-upload]');

        this.#galleryCreateButton = self.querySelector('[btn-gallery-create]');
        this.#galleryCancelButton = self.querySelector('[btn-cancel-create]');

        this.#imageUploadButton.addEventListener('click', () => {
            this.#imageManager.setAttribute('upload-mode', 'active');
        });
        this.#cancelUploadButton.addEventListener('click', () => {
            this.#imageManager.setAttribute('upload-mode', 'done');
        });

        this.#galleryCreateButton.addEventListener('click', () => {
            this.#galleryManager.setAttribute('properties-mode', 'active');
        });
        this.#galleryCancelButton.addEventListener('click', () => {
            this.#galleryManager.setAttribute('properties-mode', 'done');
        });

        const tabContainers = self.querySelectorAll('[data-tab]');
        const managerTabs = self.querySelector('manager-tabs');

        const btnImages = managerTabs.querySelector('.tab-images');
        const btnGalleries = managerTabs.querySelector('.tab-galleries');

        btnImages.addEventListener('click', () => {
            this.#toggleTab(btnGalleries, false);
            this.#toggleTab(btnImages, true);
        });

        btnGalleries.addEventListener('click', () => {
            this.#toggleTab(btnImages, false);
            this.#toggleTab(btnGalleries, true);
        });

        new MutationObserver((mutationList, _) =>
            this.#attributeObservation(mutationList, 'upload-mode', this.#imageUploadButton, this.#cancelUploadButton)
        ).observe(this.#imageManager, { attributeFilter: [ 'upload-mode' ] });

        new MutationObserver((mutationList, _) =>
            this.#attributeObservation(mutationList, 'properties-mode', this.#galleryCreateButton, this.#galleryCancelButton)
        ).observe(this.#galleryManager, { attributeFilter: [ 'properties-mode' ] });

        this.#imageUploadButton.disabled = false;
        this.#galleryCreateButton.disabled = false;
    }

    /**
     * @param {MutationRecord[]} mutationList
     * @param {string} attributeName 
     * @param {HTMLButtonElement} btnActivate
     * @param {HTMLButtonElement} btnDeactivate 
     * */
    #attributeObservation(mutationList, attributeName, btnActivate, btnDeactivate) {
        for (const mutation of mutationList) {
            if (mutation.type !== 'attributes')
                continue;

            if (mutation.attributeName !== attributeName)
                continue;

            switch (mutation.target.getAttribute(attributeName)) {
                case 'active':
                    btnActivate.toggleAttribute('hidden', true);
                    btnDeactivate.removeAttribute('hidden');
                    break;

                default:
                    btnActivate.removeAttribute('hidden');
                    btnDeactivate.toggleAttribute('hidden', true);
                    break;
            }
        }
    }

    /**
     * @param {HTMLButtonElement} button
     * @param {HTMLElement} pane 
     * @param {boolean} activate 
     */
    #toggleTab(button, activate) {
        button.classList.toggle('active', activate);
        button.ariaPressed = activate ? 'true' : 'false';

        const pane = button.ariaControlsElements.at(0);

        pane.toggleAttribute('hidden', !activate);
    }
}
customElements.define('image-gallery-component', ImageGalleryComponent);


/* IMPORT: ./components/image-manager.js */



/* IMPORT: /js/utilities/format-date.utility.js */




/* IMPORT: /js/models/image-gallery/image.model.js */




/* IMPORT: /js/models/image-gallery/image.dto.model.js */




/* IMPORT: /js/services/image-gallery.service.js */



class ImageManagerComponent extends HTMLElement {
    static observedAttributes = [ 'upload-mode' ];

    /** @type {ImageManagerComponent} */
    #self;
    #service;
    #galleryPath;
    #insertTarget;

    #listFieldset;
    #filesFieldset;
    /** @type {HTMLUListElement} */
    #fileList;
    /** @type {HTMLTemplateElement} */
    #imageItemTemplate;
    #insertImageButton;
    #deleteButton;
    #imageProperties;
    #imagePropertiesContent;
    /** @type {HTMLTemplateElement} */
    #propertiesTemplate;
    #uploadTemplete;
    #resetButton;
    #saveButton;

    constructor() {
        const component = super();
        this.#self = component;
        this.#service = imageGalleryService;
    }

    /**
     * 
     * @param {string} name 
     * @param {string} _ 
     * @param {string} newValue 
     */
    attributeChangedCallback(name, _, newValue) {
        if (name !== 'upload-mode')
            return;

        if (!this.#self.hasAttribute(name))
            return;

        switch (newValue) {
            case 'active':
                this.#listFieldset.disabled = true;

                this.#insertImageButton.disabled = true;
                this.#deleteButton.disabled = true;
                const checked = this.#fileList.querySelector(':checked');
                if (checked) checked.checked = false;

                this.#resetButton.disabled = true;
                this.#saveButton.disabled = true;
                this.#saveButton.textContent = this.#saveButton.dataset.contentUpload;
                this.#renderImageUpload();
                break;

            case 'done':
                this.#listFieldset.disabled = false;
                this.#saveButton.textContent = this.#saveButton.dataset.contentEdit;
                this.#imageProperties.innerHTML = this.#imagePropertiesContent;
                this.#self.removeAttribute('upload-mode');
                break;
        }
    }

    connectedCallback() {
        const self = this.#self;

        if (self.hasAttribute('insert-target'))
            this.#insertTarget = document.querySelector(`#${self.getAttribute('insert-target')}`);

        const managerFiles = self.querySelector('manager-files');
        this.#listFieldset = managerFiles.querySelector('fieldset');
        this.#galleryPath = managerFiles.dataset.galleryPath;
        this.#filesFieldset = managerFiles.querySelector('fieldset');
        this.#fileList = managerFiles.querySelector('ul');
        this.#imageItemTemplate = managerFiles.querySelector('[item-template]');
        this.#insertImageButton = self.querySelector('[btn-insert]');
        this.#deleteButton = self.querySelector('[btn-delete]');
        const form = self.querySelector('form');
        this.#imageProperties = self.querySelector('image-properties');
        this.#imagePropertiesContent = this.#imageProperties.innerHTML;
        this.#propertiesTemplate = self.querySelector('[properties-template]');
        this.#uploadTemplete = self.querySelector('[upload-template]');
        this.#resetButton = self.querySelector('[btn-reset]');
        this.#saveButton = self.querySelector('[btn-save]');

        if (this.#insertTarget)
            this.#insertImageButton.removeAttribute('hidden');

        this.#insertImageButton.addEventListener('click', event => this.#insertImage(event));

        this.#deleteButton.addEventListener('click', event => this.#deleteImage(event));

        managerFiles.addEventListener('change', event => {
            if (!event.target.checked)
                return;

            event.stopPropagation();

            this.#insertImageButton.disabled = false;
            this.#deleteButton.disabled = false;

            this.#renderImageProperties(event.target.dataset);
        });

        form.addEventListener('submit', event => this.#saveImage(event));

        form.addEventListener('reset', () => {
            this.#resetButton.disabled = true;
            this.#saveButton.disabled = true;

            this.#imageProperties.querySelector('[img-upload]')?.remove();
        });

        this.#service.images.subscribe({
            next: images => this.#renderImageList(images),
            nextIndexed: (_, image) => this.#updateImageListItem(image)
        }, { getCurrent: true });

        this.#filesFieldset.disabled = false;
    }

    disconnectedCallback() {}

    async #deleteImage(event) {
        event.stopPropagation();
        this.#deleteButton.disabled = true;
        this.#insertImageButton.disabled = true;
        this.#filesFieldset.disabled = true;

        const checked = this.#fileList.querySelector(':checked');

        if (!checked)
            throw new Error('Delete button clicked with no file selected');

        const id = Number(checked.dataset.imageId);

        if (id < 1)
            throw new Error('Invalid image id');

        if (await this.#service.deleteImage(id)) {
            this.#deleteButton.disabled = false;
            this.#insertImageButton.disabled = false;
            this.#filesFieldset.disabled = false;
        }
    }

    async #insertImage(event) {
        event.stopPropagation();

        const checked = this.#fileList.querySelector(':checked');

        if (!checked)
            throw new Error('Insert button clicked with no file selected');

        if (!this.#insertTarget)
            throw new Error('No place to insert image registered');

        const image = this.#service.getImage(Number(checked.dataset.imageId));

        if (!image)
            throw new Error('Image not found');

        const self = this.#self;
        const finishEvent = self.getAttribute('finish-event');
        this.#insertTarget.dataset.imageInsert = JSON.stringify(image);
        if (finishEvent) {
            const event = new CustomEvent(finishEvent, { bubbles: true });
            self.dispatchEvent(event);
        }
    }

    /** @param {Image[]} images  */
    #renderImageList(images) {
        const localDate = new Date(this.#self.dataset.modifiedOn);

        if (this.#service.imageModified <= localDate)
            return;

        this.#fileList.textContent = ''; // TODO: Loading spinner animation
        this.#imageProperties.innerHTML = this.#imagePropertiesContent;
        this.#insertImageButton.disabled = true;
        this.#deleteButton.disabled = true;
        this.#resetButton.disabled = true;
        this.#saveButton.disabled = true;

        images.forEach(image => {
            const template = this.#imageItemTemplate.content.cloneNode(true);

            const imageUrl = this.#galleryPath + image.filename;

            template.querySelector('label').title = image.title;

            /** @type {HTMLInputElement} */
            const input = template.querySelector('input');
            input.insertAdjacentText('afterend', image.title);

            /** @type {DOMStringMap} */
            const data = input.dataset;
            data.imageId = image.id;
            data.imageFilename = image.filename;
            data.imageUrl = imageUrl;
            data.imageTitle = image.title;
            data.imageDefaultTitle = image.title;
            data.imageDescription = image.description;
            data.imageDefaultDescription = image.description;
            data.imageCreatedOn = formatDate(image.createdOn);
            data.imageModifiedOn = formatDate(image.modifiedOn);

            /** @type {HTMLImageElement} */
            const img = template.querySelector('img');
            img.src = imageUrl;

            this.#fileList.appendChild(template);
        });

        this.#self.dataset.modifiedOn = formatDate(this.#service.imageModified, true);
    }

    #renderImageProperties(data) {
        this.#imageProperties.textContent = ''; // TODO: Loading spinner animation
        this.#resetButton.disabled = true;
        this.#saveButton.disabled = true;

        const template = this.#propertiesTemplate.content.cloneNode(true);
        template.querySelector('[name="id"]').defaultValue = data.imageId;
        template.querySelector('.image-header').textContent = data.imageFilename;

        const name = template.querySelector('[name="title"]');
        name.defaultValue = data.imageDefaultTitle;
        name.value = data.imageTitle;
        name.addEventListener('input', () => {
            data.imageTitle = name.value;
            this.#setUndoSaveButtonStatus([name, description]);
        });

        const description = template.querySelector('[name="description"]');
        description.defaultValue = data.imageDefaultDescription;
        description.value = data.imageDescription;
        description.addEventListener('input', () => {
            data.imageDescription = description.value;
            this.#setUndoSaveButtonStatus([name, description]);
        });

        template.querySelector('.created-on').textContent = data.imageCreatedOn;
        const modifiedOn = template.querySelector('.modified-on')
        if (data.imageModifiedOn)
            modifiedOn.textContent = data.imageModifiedOn;
        else
            modifiedOn.parentElement.innerHTML = '&nbsp;';

        const img = document.createElement('img');
        img.src = data.imageUrl;
        img.alt = 'Image preview';
        template.querySelector('.image-preview').appendChild(img);
        
        this.#imageProperties.appendChild(template);
        this.#setUndoSaveButtonStatus([name, description]);
    }
    
    #renderImageUpload() {
        const template = this.#uploadTemplete.content.cloneNode(true);
        /** @type {HTMLDivElement} */
        const imagePreview = template.querySelector('.image-preview');
        /** @type {HTMLInputElement} */
        const fileInput = template.querySelector('input-file');
        const titleInput = template.querySelector('[name="title"]');
        const descInput = template.querySelector('[name="description"]');

        const reader = new FileReader();
        reader.addEventListener('load', event => {
            const img = document.createElement('img');
            img.src = event.target.result;
            img.alt = 'Image preview';
            img.setAttribute('img-upload', '');
            const title = fileInput.files.item(0).name.replace(/(\.[a-zA-Z0-9]{1,4})$/, '');
            titleInput.value = title.charAt(0).toUpperCase() + title.slice(1);
            imagePreview.replaceChildren(img);
        });
        
        fileInput.addEventListener('change', event => {
            event.stopPropagation();
            
            if (!fileInput.files.length)
                return;

            const file = fileInput.files.item(0);
            reader.readAsDataURL(file);

            this.#resetButton.disabled = false;
            this.#setUndoSaveButtonStatus([fileInput, titleInput, descInput]);
        });

        titleInput.defaultValue = '';

        [titleInput, descInput].forEach(input => input.addEventListener('input', event => {
            event.stopPropagation();
            this.#setUndoSaveButtonStatus([fileInput, titleInput, descInput]);
        }));

        this.#imageProperties.textContent = '';
        this.#imageProperties.appendChild(template);
    }

    /** @param {Event} event */
    async #saveImage(event) {
        event.preventDefault();
        
        this.#saveButton.disabled = true;
        const formData = new FormData(event.target);
        const imageDTO = new ImageDTO(formData);

        if (formData.has('image')) {
            /** @type {File} */
            const file = formData.get('image');

            const fileReader = new FileReader();
            fileReader.addEventListener('load', async event => {
                // TODO: Create something akin to an "ImageUploadDTO" to formalize the structure
                const data = {
                    dto: imageDTO,
                    file: event.target.result.replace(/^data:\w*\/\w*;base64,/, '')
                };

                if (await this.#service.createImage(data)) {
                    this.#self.setAttribute('upload-mode', 'done');
                    this.#filesFieldset.disabled = false;
                }
            });
            fileReader.readAsDataURL(file);

            return;
        }
        
        if (await this.#service.updateImage(imageDTO)) {
            // TODO: Notification
        }
    }

    /**
     * @param {HTMLInputElement[]} fields 
     */
    #setUndoSaveButtonStatus(fields) {
        const noChanges = fields.every(field => field.value === field.defaultValue);
        this.#resetButton.disabled = noChanges;
        this.#saveButton.disabled = noChanges || !!fields.find(field => !field.checkValidity());
    }

    /** @param {Image} image  */
    #updateImageListItem(image) {
        /** @type {HTMLInputElement} */
        const input = this.#fileList.querySelector(`input[data-image-id="${image.id}"]`);

        if (!input)
            throw new Error(`Image list item with id ${image.id} can't be found`);
        
        if (input.nextSibling)
            input.nextSibling.textContent = image.title;
        else
            input.insertAdjacentText('afterend', image.title);

        /** @type {DOMStringMap} */
        const data = input.dataset;
        data.imageTitle = image.title;
        data.imageDefaultTitle = image.title;
        data.imageDescription = image.description;
        data.imageDefaultDescription = image.description;
        data.imageModifiedOn = formatDate(image.modifiedOn);

        this.#self.dataset.modifiedOn = formatDate(this.#service.imageModified, true);

        this.#renderImageProperties(data);
    }
}
customElements.define('image-manager-component', ImageManagerComponent);


/* IMPORT: /js/components/modal-popup-component.js */




/* IMPORT: /js/components/page-selector-component.js */




/* IMPORT: /js/components/page-stats-component.js */




/* IMPORT: ./components/admin/site-configuration-component.js */



/* IMPORT: /js/components/admin/config-field-component.js */




/* IMPORT: /js/services/configuration.service.js */



class SiteConfigurationComponent extends HTMLElement {
    /** @type {ConfigFieldComponent[]} */ #configFields;
    #saveable = false;

    /** @type {HTMLButtonElement} */ #saveAllButton;

    constructor() { super(); }

    connectedCallback() {
        this.#configFields = Array.from(this.querySelectorAll(customElements.getName(ConfigFieldComponent)));

        /** @type {HTMLButtonElement} */
        const saveAllButton = this.querySelector('[btn-save-all]');
        this.#saveAllButton = saveAllButton;

        saveAllButton.addEventListener('click', event => {
            event.preventDefault();
            this.#save();
        });
        
        for (const configField of this.#configFields) {
            configField.onSaveableChange((status) => {
                if (status === this.#saveable)
                    return;

                this.#saveable = this.#configFields.some(field => field.saveable);
                saveAllButton.disabled = !this.#saveable;
            });
        }
    }

    disconnectedCallback() {}

    async #save() {
        this.#saveAllButton.setAttribute('btn-loading', 'true');
        const saveableFields = this.#configFields.filter(field => field.saveable);
        const configurations = saveableFields.map(field => field.getConfiguration());

        configurationService.saveConfigurations(configurations,
            response => {
                for (const field of saveableFields) {
                    const config = response.find(c => c.name === field.name);

                    if (!config)
                        continue;

                    field.updateConfiguration(config);
                }
                this.#saveAllButton.removeAttribute('btn-loading');
            },
            errors => {
                for (const field of saveableFields) {
                    const error = errors[field.name];

                    if (!error)
                        continue;

                    field.updateErrors(error);
                }
                this.#saveAllButton.removeAttribute('btn-loading');
            }
        )

    }
}

customElements.define('site-configuration-component', SiteConfigurationComponent);



/* IMPORT: /js/components/tabbed-content-component.js */

class TabbedContentComponent extends HTMLElement {
    /** @type {HTMLButtonElement} */ #activeTab;

    constructor() { super(); }

    connectedCallback() {
        /** @type {HTMLUListElement} */
        const tablist = this.querySelector('[role="tablist"]');

        tablist.addEventListener('focusin', event => {
            if (tablist.contains(event.relatedTarget))
                return false;

            this.#activeTab.focus();
        });

        this.#activeTab = tablist.querySelector('.active');

        /** @type {HTMLButtonElement[]} */
        const tabButtons = Array.from(tablist.querySelectorAll('[role="tab"]'));
        /** @type {HTMLDivElement[]} */
        const tabPanels = tabButtons.map(btn => btn.ariaControlsElements.at(0));

        const firstTab = tabButtons.at(0);
        const lastTab = tabButtons.at(-1);

        for (let i = 0; i < tabButtons.length; i++) {
            const button = tabButtons[i];
            const panel = button.ariaControlsElements.at(0);
            
            button.addEventListener('keydown', event => {
                switch (event.key) {
                    case 'Home':
                        firstTab.focus();
                        firstTab.click();
                        break;

                    case 'ArrowLeft':
                        this.#changeTab(tabButtons, i, -1);
                        break;

                    case 'ArrowRight':
                        this.#changeTab(tabButtons, i, 1);
                        break;

                    case 'End':
                        lastTab.focus();
                        lastTab.click();
                        break;

                    default:
                        return;
                }

                event.preventDefault();
                event.stopPropagation();
            });

            button.addEventListener('click', event => {
                event.stopPropagation();
                if (this.#activeTab === button)
                    return;

                this.#activeTab = button;

                tabButtons.forEach(btn => {
                    const active = (btn === button);
                    btn.ariaSelected = active;
                    btn.classList.toggle('active', active);
                });
                tabPanels.forEach(pnl => {
                    const active = (pnl === panel);
                    pnl.hidden = !active;
                    pnl.ariaExpanded = active;
                });
            });
        }
    }

    disconnectedCallback() {}

    /**
     * @param {HTMLButtonElement[]} list 
     * @param {number} index 
     * @param {-1|1} direction
     */
    #changeTab(list, index, direction) {
        let targetIndex = index + direction;
        const lastIndex = list.length - 1;

        if (targetIndex < 0)
            targetIndex = lastIndex;
        else if (targetIndex > lastIndex)
            targetIndex = 0;

        const tab = list[targetIndex];
        tab.focus();
        tab.click();
    }
}

customElements.define('tabbed-content-component', TabbedContentComponent);



/* IMPORT: ./components/text-editor.js */



/* IMPORT: /js/constants/editor-constants.js */




/* IMPORT: /js/utilities/paste.utility.js */



/* IMPORT: /js/constants/editor-constants.js */



/** A row/block of pasted text
 * @typedef {Object} TextRow
 * @property {(string|null)} tag
 * @property {string} content
*/

/**
 * @param {TextRow[]} textRows The rows/blocks of pasted text
 * @param {Node} node Node derived from the current selection
 * @param {number} offset Offset derived from the current selection
 */
function fillFirstContainer(textRows, node, offset) {
    const parentElement = node.parentElement;
    const parentLength = parentElement.textContent.length;
    parentElement.innerHTML = parentElement.innerHTML.substring(0, offset) + textRows.shift().content + parentElement.innerHTML.substring(offset);
    stripUnwantedAttributes(parentElement);
    setCaretPosition(parentElement, parentLength - offset);
}

/**
 * @param {TextRow[]} textRows 
 * @param {HTMLElement} container 
 */
function fillLastContainer(textRows, container) {
    const lastRow = textRows.pop().content;
    container.innerHTML = lastRow + container.innerHTML;
    stripUnwantedAttributes(container);
}

/**
 * @param {TextRow[]} textRows 
 * @param {HTMLElement} lastContainer 
 * @param {Number} originalLength
 */
function fillRemainingContainers(textRows, lastContainer, originalLength) {
    for (const row of textRows) {
        const betweenBlock = document.createElement(row.tag ?? containerTags[0]);
        betweenBlock.innerHTML = row.content;
        stripUnwantedAttributes(betweenBlock);
        lastContainer.parentNode.insertBefore(betweenBlock, lastContainer);
    }

    setCaretPosition(lastContainer, originalLength);
}

/**
 * @param {HTMLElement} parent 
 * @param {number} originalLength 
 * @param {number} cumulativeLength 
 */
function setCaretPosition(parent, originalLength, cumulativeLength = 0) {
    const children = Array.from(parent.childNodes).reverse();

    for (const child of children) {
        cumulativeLength += child.textContent.length;

        if (originalLength > cumulativeLength)
            continue;

        if (child.nodeType === Node.TEXT_NODE) {
            window.getSelection().setPosition(child, cumulativeLength - originalLength);
            break;
        }

        setCaretPosition(child, originalLength, cumulativeLength - child.textContent.length);
        break;
    }
}

/**
 * @param {string} text
 * @return {TextRow[]}
 */
function splitIntoContainerRows(text) {
    const textRows = [];

    while (text) {
        const match = text.match(regexMatchContainers);

        if (!match) {
            textRows.push({tagName: null, content: text});
            break;
        }

        if (match.index > 0)
            textRows.push({tagName: null, content: text.substring(0, match.index)});

        textRows.push({tagName: match[1].toLowerCase(), content: match[2]});
        text = text.substring(match.index + match[0].length);
    }

    return textRows;
}

/**
 * @param {HTMLElement} node 
 */
function stripUnwantedAttributes(node) {
    for (const tag in allowedAttributes) {
        const elements = node.querySelectorAll(tag);
        /** @type {string[]} */
        const attributes = allowedAttributes[tag];

        for (const element of elements) {
            Array.from(element.attributes).forEach(attr => {
                if (!attributes.find(name => name === attr.localName))
                    element.removeAttribute(attr.localName);
            })
        }
    }
}


/* IMPORT: /js/utilities/form.utility.js */

/** Fills a select element with options from an iterable collection of key-value pairs
 * @param {HTMLSelectElement} select
 * @param {(Map<(string|number), string>|[(string|number), string][])} keyValues */
function fillSelect(select, keyValues) {
    for (const [key, value] of keyValues) {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = value;
        select.appendChild(option);
    }
}


/* IMPORT: /js/models/image-gallery/gallery.model.js */




/* IMPORT: /js/models/image-gallery/image.model.js */




/* IMPORT: /js/models/selection-data.model.js */




/* IMPORT: /js/services/undo-management.service.js */



class TextEditorComponent extends HTMLElement {
    static #keyMods = Object.freeze({ none: 0b0, shift: 0b1, ctrl: 0b10, alt: 0b100 });

    /** @type {TextEditorComponent} */ #self;
    #undo = undoManagementService;
    /** @type {SelectionData} */
    #latestSelection;

    #fieldset;
    /** @type {HTMLSelectElement} */ #blockSelector;
    /** @type {HTMLButtonElement[]} */ #tagButtons;
    /** @type {HTMLButtonElement} */ #linkButton;
    /** @type {HTMLButtonElement[]} */ #blockAttributeButtons;
    /** @type {HTMLButtonElement} */ #pageBreakButton;
    /** @type {HTMLElement} */ #textBoxContainer;
    /** @type {HTMLElement} */ #textBox;
    /** @type {HTMLTextAreaElement} */  #htmlEditor;

    /** @type {HTMLElement} */ #optionsPanel;
    /** @type {Object.<string, HTMLButtonElement>} */ #optionsButtons = {};
    /** @type {HTMLElement} */ #optionForms;
    /** @type {HTMLElement} */ #optionsElement;

    /** @type {MutationObserver} */ #mutationObserver;

    /** @type {Function[]} */ #onChange = [];

    constructor() {
        const component = super();
        this.#self = component;

        this.#onSelectionChange = this.#onSelectionChange.bind(this);
    }

    connectedCallback() {
        const self = this.#self;
        self.toggleAttribute('hidden', true);

        this.#fieldset = self.querySelector('fieldset');
        this.#blockSelector = this.#fieldset.querySelector('[select-blocktype]');
        this.#tagButtons = Array.from(this.#fieldset.querySelectorAll('[data-tag]'));
        this.#linkButton = this.#fieldset.querySelector('[btn-link]');
        this.#blockAttributeButtons = Array.from(this.#fieldset.querySelectorAll('[data-block-attribute]'));
        this.#pageBreakButton = this.#fieldset.querySelector('[btn-pagebreak]');

        const htmlCheck = self.querySelector('[checkbox-html]');
        this.#textBoxContainer = self.querySelector('text-box-container');
        this.#textBox = this.#textBoxContainer.querySelector('text-box');

        this.#htmlEditor = self.querySelector('[html-editor]');

        this.#optionsPanel = self.querySelector('options-panel');
        this.#optionsPanel.querySelectorAll('[element-option]').forEach(
            btn => this.#optionsButtons[btn.getAttribute('element-option')] = btn
        );
        this.#optionForms = Array.from(this.#optionsPanel.querySelectorAll('form'));
        this.#optionsPanel.addEventListener('animationend', (event) => {
            if (event.animationName === 'panel-out')
                this.#optionsPanel.classList.replace('panel-out', 'hidden');
            else
                this.#optionsPanel.classList.remove('panel-in');
        });

        document.addEventListener('selectionchange', this.#onSelectionChange);

        fillSelect(this.#blockSelector, containerTagsAndLabels);

        this.#blockSelector.addEventListener('change', event => {
            event.stopPropagation();

            if (document.getSelection().anchorNode !== this.#textBox)
                this.#toggleTag({ name: this.#blockSelector.value });

            this.#textBox.focus();
        });

        this.#tagButtons.forEach(button => button.dataset.shortcut && button.addEventListener('click', () => this.#toggleTag({ name: button.dataset.tag.toLowerCase() })));

        this.#linkButton.addEventListener('click', () => this.#addLink(this.#linkButton));

        for (const button of this.#blockAttributeButtons) {
            button.addEventListener('click', () => this.#toggleBlockAttribute(button));
        }

        this.#pageBreakButton.addEventListener('click', () => this.#insertPageBreak());

        this.#textBox.addEventListener('click', (event) => {
            const link = this.#getMatchingAncestor(event.target, 'a');

            if (link && link.href && this.#hasKeyMods(event, TextEditorComponent.#keyMods.ctrl)) {
                event.preventDefault();
                window.open(link.href, '_blank');
                return;
            }
        });

        this.#textBox.addEventListener('input', () => {
            const selection = document.getSelection();
            const node = selection.anchorNode;
            if (node.nodeType === Node.TEXT_NODE && node.parentElement === this.#textBox) {
                this.#getBlockElement(node);
                selection.setPosition(node, node.textContent.length);
            }

            this.#undo.add(this.#textBox, true);
        });

        this.#textBox.addEventListener('keydown', event => {
            this.#textboxKeydown(event);
        });

        this.#textBox.addEventListener('click', event => {
            if (event.ctrlKey)
                return;

            const element = event.target;
            const options = elementsWithOptions[element.localName];
            const isMatch = !!options;

            this.#optionsElement = null;
            
            if (isMatch) {
                this.#optionsPanel.classList.replace('hidden', 'panel-in');
            }
            else if (!this.#optionsPanel.classList.contains('hidden'))
                this.#optionsPanel.classList.toggle('panel-out', true);

            if (!isMatch)
                return;

            event.stopPropagation();
            this.#adaptOptionsPanel(element, options);
        }, { capture: true });

        this.#setupPanelOptions();

        this.#mutationObserver = new MutationObserver((mutationList, _) => {
            for (const record of mutationList) {
                if (record.target !== self.#textBox)
                    continue;

                switch (record.attributeName) {
                    case 'data-gallery-insert':
                        if (!self.#textBox.hasAttribute('data-gallery-insert'))
                            continue;
                        
                        this.#addGallery();
                        break;

                    case 'data-image-insert':
                        if (!self.#textBox.hasAttribute('data-image-insert'))
                            continue;
                
                        this.#addImage();
                        break;

                    default:
                        continue;
                }
                break;
            }

            if (this.#onChange.length)
                this.#onChange[0].call(this);
        });
        this.#mutationObserver.observe(
            this.#textBox, {
                characterData: true,
                childList: true,
                subtree: true,
                attributeFilter: ['data-image-insert', 'data-gallery-insert']
            }
        );

        this.#htmlEditor.addEventListener('input', () => {
            this.#undo.clear(this.#textBox);
            const lines = this.#htmlEditor.value.split(/\r?\n|\r|\n/g);
            this.#textBox.innerHTML = lines.map(line => line.trim()).join('');
        });
        this.#htmlEditor.addEventListener('change', event => event.stopPropagation());

        htmlCheck.addEventListener('change', event => {
            event.stopPropagation();

            const editHtml = htmlCheck.checked;

            if (editHtml)
                this.#htmlEditor.value = this.#getContent(true);

            this.#textBoxContainer.toggleAttribute('hidden', editHtml);
            this.#htmlEditor.toggleAttribute('hidden', !editHtml);
        });

        self.removeAttribute('hidden');
    }

    disconnectedCallback() {
        document.removeEventListener('selectionchange', this.#onSelectionChange);
    }

    /** Gives outside access to the text-box content */
    get content() {
        const self = this;

        return {
            get html() {
                self.#encloseRootText();
                return {
                    get full() { return self.#textBox.innerHTML ?? ''; },
                    get rest() { return self.#textBox.innerHTML.match(/^.*(?:<hr page-break(?:="")?>)(.+)$/si)?.at(1) ?? ''; },
                    get short() { return self.#textBox.innerHTML.match(/^(.*<hr page-break(?:="")?>)/si)?.at(1) ?? self.#textBox.innerHTML ?? ''; }
                };
            },
            /** @param {string} htmlContent  */
            set html(htmlContent) {
                self.#textBox.innerHTML = htmlContent;
                self.#htmlEditor.textContent = htmlContent;
                self.#htmlEditor.value = htmlContent;
            },
            get text() { return self.#textBox.textContent; },
            get media() {
                return [
                    ...self.#textBox.querySelectorAll('img-gallery'),
                    ...self.#textBox.querySelectorAll('img-wrapper')
                ];
            },
            /** @param {() => void} func  */
            set onChange(func) {
                if (typeof func !== 'function')
                    throw new Error('onChange parameter is not a function');

                while (self.#onChange.length) {
                    self.#onChange.pop();
                }

                self.#onChange.push(func);
            },
            reset() {
                self.#textBox.textContent = '';
                self.#htmlEditor.textContent = '';
                self.#htmlEditor.value = '';
            }
        };
    }

    /**
     * @param {HTMLElement} editorElement 
     * @param {string[]} options 
    */
    #adaptOptionsPanel(editorElement, options) {
        console.log('adapting options panel:', editorElement, options);
        this.#optionsElement = editorElement;

        for (const form of this.#optionForms) {
            form.hidden = true;
        }

        const buttons = this.#optionsButtons;
        for (const attribute in buttons) {
            const nonValidOption = !options.includes(attribute);
            const button = buttons[attribute];
            button.hidden = nonValidOption;
            button.disabled = nonValidOption;

            if (nonValidOption || attribute === 'delete')
                continue;

            /** @type {HTMLInputElement} */
            const firstFormInput = button.nextElementSibling.firstElementChild;
            firstFormInput.form.reset();

            const oldValue = editorElement.getAttribute(attribute);

            if (oldValue === null)
                continue;

            switch (firstFormInput.type) {
                case 'text':
                    firstFormInput.value = oldValue;
                    continue;
                
                case 'number':
                    const match = oldValue?.toLowerCase()
                        .match(/^(\d+)([a-z]*|%)$/);

                    if (match?.at(0) == undefined)
                        continue;

                    firstFormInput.value = match[1];

                    /** @type {HTMLSelectElement} */
                    const select = firstFormInput.nextElementSibling;

                    if (match[2] && select?.localName === 'select')
                        select.value = match[2];

                    continue;
                
                case 'checkbox':
                    firstFormInput.checked = ['', 'true', 'yes', '1'].includes(oldValue);
                    continue;
            }
        }
    }

    #addGallery() {
        /** @type {Gallery} */
        const gallery = JSON.parse(this.#textBox.getAttribute('data-gallery-insert'));
        this.#textBox.removeAttribute('data-gallery-insert');

        this.#makeSelection(this.#latestSelection);

        this.#toggleTag({
            name: 'img-gallery',
            attributes: {
                'gallery-id': gallery.id,
                'aspect-ratio': '16/9',
                'width': '50%',
                'transition-time': '2000ms',
                'wait-time': '2000ms'
            }
        });
    }

    /** Add an image using data from the component's data-image-insert attribute */
    #addImage() {
        /** @type {Image} */
        const image = JSON.parse(this.#textBox.getAttribute('data-image-insert'));
        this.#textBox.removeAttribute('data-image-insert');

        this.#makeSelection(this.#latestSelection);

        this.#toggleTag({
            name: 'img-wrapper',
            attributes: {
                'image-id': image.id
            }
        });
    }

    /**
     * Add a hyperlink to the selected text
     * 
     * @param {HTMLButtonElement} button 
     */
    #addLink(button) {
        const selection = window.getSelection();
        const tagName = button.dataset.tag.toLowerCase();

        const anchorMatch = this.#getMatchingAncestor(selection.anchorNode, tagName);
        const focusMatch = this.#getMatchingAncestor(selection.focusNode, tagName);

        if (anchorMatch || focusMatch) {
            if (anchorMatch === focusMatch) {
                const selectionData = new SelectionData(selection);
                anchorMatch.replaceWith(...anchorMatch.childNodes);
                selection.setBaseAndExtent(
                    selectionData.startNode,
                    selectionData.startOffset,
                    selectionData.endNode,
                    selectionData.endOffset
                );
            }

            return;
        }

        let linkText;
        if (selection.isCollapsed) {
            linkText = prompt(button.dataset.textQuery ?? 'Please input display text:', this.#getWord(selection));

            if (!linkText)
                return;
        }
        
        let linkUrl;
        let urlQuery = button.dataset.urlQuery ?? 'Please input link:';

        do {
            linkUrl = prompt(urlQuery, 'https://');
            
            if (!linkUrl)
                return;

            const emailMatch = linkUrl.match(/(?!.*\.{2,})^(mailto:)?[\w\-\.\%\/\+]{1,64}\@[\w\.]{1,64}\.[a-zA-Z0-9\-]{1,32}$/);
            if (emailMatch) {
                if (!emailMatch[1])
                    linkUrl = `mailto:${linkUrl}`;
                break;
            }

            if (!linkUrl.match(/^[\w\/][\w\-\.\/\?\+:#=%@]+$/)) {
                linkUrl = '';
                urlQuery = button.dataset.urlInvalid ?? 'Invalid link. Please try again:';
                continue;
            }

            const isRelative = linkUrl.match(/^(?:\/?\w[\w\-]*)+(?:\.[a-zA-Z0-9]+)?(?:(?:\?|\#)[=\w%]*)?$/);

            if (!isRelative && !linkUrl.match(/^[a-z]{3,}:/))
                linkUrl = `https://${linkUrl}`;
        }
        while(!linkUrl)

        this.#toggleTag({
            name: tagName,
            content: linkText,
            attributes: {
                href: linkUrl,
                ...(linkUrl.includes('://') && { target: '_blank' })
            }
        });
    }

    #addParagraphBreak(textNode, offset) {
        const blockNode = this.#getBlockElement(textNode);
        const newBlock = document.createElement(blockNode.localName);
        blockNode.insertAdjacentElement('afterend', newBlock);

        const splitTree = (start, destination) => {
            let foundCenter = false;

            for (const node of Array.from(start.childNodes)) {
                if (node.contains(textNode)) {
                    foundCenter = true;

                    switch (node.nodeType) {
                        case Node.ELEMENT_NODE:
                            const twin = document.createElement(node.localName);
                            destination.appendChild(twin);
                            splitTree(node, twin);
                            break;

                        case Node.TEXT_NODE:
                            const newHalf = document.createTextNode(node.textContent.substring(offset));
                            node.textContent = node.textContent.substring(0, offset);
                            destination.appendChild(newHalf);
                            break;
                    }

                    continue;
                }

                if (foundCenter)
                    destination.appendChild(node);
            }
        }

        splitTree(blockNode, newBlock);

        return newBlock;
    }

    /**
     * 
     * @param {Text[]} textNodes
     * @param {Object} tagInfo
     * @param {SelectionData} selectionData 
     */
    #applyContentTag(textNodes, tagInfo, selectionData) {
        let collapsedOffset = false;

        if (selectionData.isCollapsed) {
            if (
                selectionData.startOffset === 0
                || !selectionData.startNode.textContent[selectionData.startOffset-1].trim()
                || selectionData.startOffset === selectionData.startNode.textContent.length
                || !selectionData.startNode.textContent[selectionData.startOffset].trim()
            ) {
                this.#insertContentElement(tagInfo, selectionData);
                return;
            }
            const start = textNodes[0].textContent.lastIndexOf(' ', selectionData.startOffset) + 1;
            const end = textNodes[0].textContent.indexOf(' ', selectionData.startOffset);

            collapsedOffset = selectionData.startOffset - start;

            selectionData.startOffset = start;
            selectionData.endOffset = (end < 0) ? textNodes[0].textContent.length : end;
        }

        if (textNodes[0] === selectionData.startNode && selectionData.startOffset > 0) {
            const node = textNodes[0];
            const newNode = document.createTextNode(node.textContent.substring(0, selectionData.startOffset));
            node.parentNode.insertBefore(newNode, node);
            node.textContent = node.textContent.substring(selectionData.startOffset);

            if (textNodes.length === 1)
                selectionData.endOffset -= selectionData.startOffset;

            selectionData.startOffset = 0;
        }

        if (textNodes[textNodes.length-1] === selectionData.endNode && selectionData.endOffset < textNodes[textNodes.length-1].textContent.length) {
            const node = textNodes[textNodes.length-1];
            const newNode = document.createTextNode(node.textContent.substring(selectionData.endOffset));
            node.parentNode.insertBefore(newNode, node);
            node.parentNode.insertBefore(node, newNode);
            node.textContent = node.textContent.substring(0, selectionData.endOffset);

            selectionData.endOffset = node.textContent.length;
        }

        let latestBlock = null;
        let blockMembers = [ ];
        
        for (const node of textNodes) {
            let newBlock = this.#getBlockElement(node);
            latestBlock ??= newBlock;

            if (newBlock === latestBlock) {
                blockMembers.push(node);
                continue;
            }

            latestBlock = newBlock;
            this.#encloseNodes(blockMembers, tagInfo);
            blockMembers = [node];
        }

        this.#encloseNodes(blockMembers, tagInfo);

        if (typeof collapsedOffset === 'number') {
            selectionData.startOffset = selectionData.endOffset = collapsedOffset;
        }
    }

    /**
     * 
     * @param {Node[]} nodes 
     * @param {Object} tagInfo
     * @param {String} tagInfo.name
     * @param {String} tagInfo.content
     * @param {Object} tagInfo.attributes
     * @param {Object} tagInfo.dataset
     */
    #encloseNodes(nodes, tagInfo) {
        const newElement = document.createElement(tagInfo.name);
        
        for (const attribute in tagInfo.attributes) {
            newElement.setAttribute(attribute, tagInfo.attributes[attribute]);
        }
        
        for (const dataKey in tagInfo.dataset) {
            newElement.dataset[dataKey] = tagInfo.dataset[dataKey];
        }

        if (nodes.length === 1) {
            nodes[0].parentNode.insertBefore(newElement, nodes[0]);
            newElement.appendChild(nodes[0]);
            
            if (tagInfo.content)
                nodes[0].textContent = tagInfo.content;

            return;
        }

        const range = document.createRange();
        range.setStart(nodes[0], 0);
        const endNode = nodes[nodes.length-1]; 
        range.setEnd(endNode, endNode.length);

        const ancestor = range.commonAncestorContainer;
        let inRange = false;
        const relevantChildren = Array.from(ancestor.childNodes).filter(c => {
            if (!inRange && c.contains(nodes[0]))
                inRange = true;

            if (inRange && c.contains(endNode)) {
                inRange = false;
                return true;
            }

            return inRange;
        });

        ancestor.insertBefore(newElement, relevantChildren[0]);
        newElement.replaceChildren(...relevantChildren);

        for (const child of relevantChildren) {
            if (child?.localName === tagInfo.name) {
                Array.from(child.childNodes).forEach(grandchild => {
                    child.parentNode.insertBefore(grandchild, child);
                });
                child.remove();
            }
        }
    }

    /** Encloses any text nodes placed directly in the text-box in an appropriate container element */
    #encloseRootText() {
        for (const rootChild of this.#textBox.childNodes) {
            if (rootChild.nodeType !== Node.TEXT_NODE)
                continue;

            const tag = rootChild.previousSibling?.localName
                ?? rootChild.nextSibling?.localName
                ?? containerTags[0];

            const newElement = document.createElement(tag);
            this.#textBox.insertBefore(newElement, rootChild);
            newElement.appendChild(rootChild);
        }
    }

    /**
     * Extracts the selected text from the provided list of elements
     * 
     * @param {Text[]} textNodes 
     * @param {HTMLElement[]} elements 
     * @param {SelectionData} selectionData
     */
    #extractSelectionFromTags(textNodes, elements, selectionData) {
        if (textNodes.length !== elements.length) {
            console.error('removeInlineTag called without matching in-data');
            return;
        }

        const uniqueElements = new Set(elements);
        const tagName = elements[0].localName;

        if (!selectionData.isCollapsed) {
            if (textNodes[0] === selectionData.startNode && selectionData.startOffset > 0) {
                const node = textNodes[0];
                const newText = document.createTextNode(node.textContent.substring(0, selectionData.startOffset));
                const newElement = document.createElement(tagName);
                newElement.appendChild(newText);
                node.parentNode.insertBefore(newElement, node);
                node.textContent = node.textContent.substring(selectionData.startOffset);

                if (textNodes.length === 1)
                    selectionData.endOffset -= selectionData.startOffset;

                selectionData.startOffset = 0;
            }

            if (textNodes[textNodes.length-1] === selectionData.endNode && selectionData.endOffset < textNodes[textNodes.length-1].textContent.length) {
                const node = textNodes[textNodes.length-1];
                const newText = document.createTextNode(node.textContent.substring(selectionData.endOffset));
                const newElement = document.createElement(tagName);
                newElement.appendChild(newText);
                node.parentNode.insertBefore(newElement, node);
                node.parentNode.insertBefore(node, newElement);
                node.textContent = node.textContent.substring(0, selectionData.endOffset);

                selectionData.endOffset = node.textContent.length;
            }
        }

        for (const element of uniqueElements) {
            const parent = element.parentNode;
            const children = Array.from(element.childNodes);
            element.replaceWith(...element.childNodes);

            const firstChild = children[0];
            const lastChild = children[children.length-1];
            if (firstChild.nodeType === Node.TEXT_NODE && firstChild.previousSibling?.nodeType === Node.TEXT_NODE) {
                if (element === elements[0]) {
                    selectionData.startOffset += firstChild.previousSibling.textContent.length;

                    if (selectionData.startNode === selectionData.endNode)
                        selectionData.endOffset += firstChild.previousSibling.textContent.length;
                }
                firstChild.textContent = firstChild.previousSibling.textContent + firstChild.textContent;
                firstChild.previousSibling.remove();
            }
            else if (lastChild.nodeType === Node.TEXT_NODE && lastChild.nextSibling?.nodeType === Node.TEXT_NODE) {
                lastChild.textContent += lastChild.nextSibling.textContent;
                lastChild.nextSibling.remove();
            }
        }
    }

    /**
     * Searches through parent elements for a block element, until an end node is reached.
     * Creates a new block element in the endNode if none can be found.
     * @param {Node} childNode 
     * @param {String} tagName
     * @returns {HTMLElement}
     */
    #getBlockElement(childNode, tagName = null) {
        const textBox = this.#textBox;

        if (!tagName)
            tagName = this.#blockSelector.value
                ? this.#blockSelector.value
                : containerTags[0];

        if (!childNode || childNode === textBox) {
            const newElement = document.createElement(tagName);
            textBox.appendChild(newElement);
            return newElement;
        }

        if (childNode.nodeType === Node.TEXT_NODE && childNode.parentElement !== textBox)
            childNode = childNode.parentElement;

        while (childNode && childNode !== textBox) {
            if (this.#isBlockType(childNode.localName))
                return childNode;

            if (childNode.parentElement === textBox)
                break;

            childNode = childNode.parentElement;
        }

        const newElement = document.createElement(tagName);
        textBox.insertBefore(newElement, childNode);
        newElement.appendChild(childNode);
        return newElement;
    }

    /**
     * @param {Boolean} doFormat 
     * @returns {String}
     */
    #getContent(doFormat = false) {
        let htmlOutput = this.#textBox.innerHTML;

        if (!doFormat)
            return htmlOutput;

        for (const tag of containerTags)
            htmlOutput = htmlOutput.replaceAll(`><${tag}>`, `>\r\n<${tag}>`);

        return htmlOutput.replaceAll('><!--', '>\r\n<!--');
    }

    /**
     * Searches through parent elements for an ancestor, until an end node is reached
     * @param {Node} node 
     * @param {string} tagName 
     * @returns {(HTMLElement|false)}
     */
    #getMatchingAncestor(node, tagName) {
        if (node.nodeType === Node.TEXT_NODE)
            node = node.parentElement;

        while (node && node !== this.#textBox) {
            if (node.localName === tagName)
                return node;

            node = node.parentElement;
        }

        return false;
    }

    /**
     * Retrieves an array of the text nodes in the current selection
     * 
     * @param {SelectionData} selectionData 
     * @returns {Text[]}
     */
    #getTextNodesFromSelection(selectionData = null) {
        selectionData ??= new SelectionData(window.getSelection());

        if (!selectionData.startNode)
            return [];

        if (selectionData.startNode === selectionData.endNode)
            if (selectionData.startNode.nodeType === Node.TEXT_NODE)
                return [ selectionData.startNode ];
            else
                return [];

        const textNodes = [];

        let foundStart = false,
            foundEnd = false;

        const searchChildren = (start) => {
            for (const node of start.childNodes) {
                if (foundEnd)
                    return;

                if (node === selectionData.startNode)
                    foundStart = true;

                if (foundStart && node.nodeType === Node.TEXT_NODE) {
                    textNodes.push(node);
                }

                searchChildren(node);

                if (node === selectionData.endNode)
                    foundEnd = true;
            }
        }

        const range = document.createRange();
        range.setStart(selectionData.startNode, selectionData.startOffset);
        range.setEnd(selectionData.endNode, selectionData.endOffset);

        searchChildren(range.commonAncestorContainer);

        return textNodes;
    }

    /**
     * Returns the word that surrounds the caret position
     * 
     * @param {Selection} selection 
     * @returns {String}
     */
    #getWord({anchorNode, anchorOffset}) {
        if (
            anchorOffset === 0
            || !anchorNode.textContent[anchorOffset-1].trim()
            || anchorOffset === anchorNode.textContent.length
            || !anchorNode.textContent[anchorOffset].trim()
        )
        return '';

        const text = anchorNode.textContent;

        const end = text.indexOf(' ', anchorOffset);

        return text.substring(
            text.lastIndexOf(' ', anchorOffset) + 1,
            (end < 0)
                ? text.length
                : end
        );
    }

    /**
     * Checks of the event has exactly the specified modifiers.
     * Uses static keyModifiers enum
     * 
     * @param {Event} event 
     * @param {Number} modifiers 
     * @returns {Boolean}
     */
    #hasKeyMods(event, modifiers) {
        return modifiers === ((event.shiftKey * 0b1) + (event.ctrlKey * 0b10) + (event.altKey * 0b100));
    }

    /**
     * Inserts an element containing a text node
     * @param {Object} tagInfo 
     * @param {String} tagInfo.name 
     * @param {String} tagInfo.content 
     * @param {Object} tagInfo.attributes 
     * @param {Object} tagInfo.dataset
     * @param {SelectionData} selectionData 
     */
    #insertContentElement(tagInfo, selectionData) {
        selectionData ??= new SelectionData(window.getSelection());
        const isTextElement = textContentTags.some(t => t === tagInfo.name);

        const element = document.createElement(tagInfo.name);

        for (const attribute in tagInfo.attributes) {
            element.setAttribute(attribute, tagInfo.attributes[attribute]);
        }

        for (const dataKey in tagInfo.dataset) {
            element.dataset[dataKey] = tagInfo.dataset[dataKey];
        }

        let textNode;
        if (isTextElement) {
            element.innerHTML = tagInfo.content ?? '&nbsp';
            textNode = element.firstChild;
        }
        
        const range = document.createRange();
        range.setStart(selectionData.startNode, selectionData.startOffset);
        range.collapse();

        if (selectionData.startNode === this.#textBox) {
            const block = document.createElement(this.#blockSelector.value);
            block.appendChild(element);
            range.insertNode(block);
        }
        else
            range.insertNode(element);

        if (textNode) {
            selectionData.isCollapsed = false;
            selectionData.startNode = selectionData.endNode = textNode;
            selectionData.startOffset = 0;
            selectionData.endOffset = textNode.textContent.length;
            return;
        }
        
        selectionData.isCollapsed = true;
        selectionData.startNode = selectionData.endNode = element.nextSibling ?? element.parentElement;
        selectionData.startOffset = selectionData.endOffset = element.nextSibling ? 0 : 1;
    }

    #insertPageBreak() {
        const textBox = this.#textBox;
        const selectionData = new SelectionData(getSelection());

        const existingPageBreaks = textBox.querySelectorAll('hr[page-break]');

        for (const pageBreak of existingPageBreaks)
            pageBreak.remove();

        const blockElement = this.#getBlockElement(selectionData.startNode);
        const pageBreak = document.createElement('hr');
        pageBreak.toggleAttribute('page-break', true);

        if (selectionData.startNode === blockElement || selectionData.startNode === this.#textBox) {
            selectionData.startNode = selectionData.endNode = pageBreak;
            selectionData.startOffset = selectionData.endOffset = 1;
        }

        if (!blockElement.firstChild || blockElement.innerHTML === '<br>')
            blockElement.replaceWith(pageBreak);
        else
            blockElement.insertAdjacentElement('afterend', pageBreak);
    }

    /**
     * Checks if the specified tag type is in the list of block tags
     * 
     * @param {string} tagName 
     * @returns {boolean}
     */
    #isBlockType(tagName) {
        return !!containerTags.find(tag => tag === tagName);
    }

    /**
     * Makes a new selection based on the provided SelectionData object
     * 
     * @param {SelectionData} selectionData 
     * @param {Node} selectionData.startNode 
     * @param {Number} selectionData.startOffset 
     * @param {Node} selectionData.endNode 
     * @param {Number} selectionData.endOffset 
     */
    #makeSelection({startNode, startOffset, endNode = null, endOffset = null}) {
        this.#textBox.focus();

        if (!endNode || !endOffset) {
            window.getSelection().setPosition(startNode, startOffset);
            return;
        }

        window.getSelection().setBaseAndExtent(startNode, startOffset, endNode, endOffset);
    }

    /**
     * SelectionChange event handler for the document root
     */
    #onSelectionChange = () => {
        const selection = window.getSelection();
        const isCurrentTextbox = this.#textBox.contains(selection.anchorNode)
                              && this.#textBox.contains(selection.focusNode);

        this.#fieldset.disabled = !isCurrentTextbox;

        if (!isCurrentTextbox) {
            this.#tagButtons.forEach(b => b.classList.remove('highlight'));
            this.#blockAttributeButtons.forEach(b => b.classList.remove('highlight'));
            return;
        }

        this.#latestSelection = new SelectionData(selection);

        const selectedTextNodes = this.#getTextNodesFromSelection(this.#latestSelection);

        if (selectedTextNodes.length === 0) {
            [this.#blockSelector.value] = containerTags;
            this.#blockAttributeButtons.forEach(b => b.classList.remove('highlight'));
        }
        else {
            const selectedBlocks = [ ...new Set(
                selectedTextNodes.map(n => this.#getBlockElement(n))
            )];

            const identicalBlocks = selectedBlocks.length > 0
                && selectedBlocks.every((block, _, arr) => block && block.localName === arr[0].localName);

            this.#blockSelector.value = identicalBlocks
                ? selectedBlocks[0].localName
                : null;

            this.#linkButton.disabled = (new Set(selectedBlocks)).size !== 1;

            for (const button of this.#blockAttributeButtons) {
                button.classList.toggle('highlight',
                    selectedBlocks.length && selectedBlocks.every(block => block.hasAttribute(button.dataset.blockAttribute))
                );
            }
        }

        for (const btn of this.#tagButtons) {
            btn.classList.toggle('highlight',
                !!selectedTextNodes.length
                && selectedTextNodes.every(n => !!this.#getMatchingAncestor(n, btn.dataset.tag.toLowerCase()))
            );
        }

        this.#pageBreakButton.disabled = !this.#latestSelection.isCollapsed;
    }

    #optionDelete() {
        this.#optionsPanel.classList.add('panel-out');
        this.#optionsElement?.remove();

        const buttons = this.#optionsButtons;
        for (const btnName in buttons) {
            if (btnName === 'delete')
                continue;

            buttons[btnName].parentElement.hidden = true;
            buttons[btnName].disabled = true;
        }

        this.#optionsElement = null;
    }

    async #paste(pasteHtml = true) {
        const textBox = this.#textBox;
        this.#undo.add(textBox);

        const selection = window.getSelection();

        const clipboardContent = await navigator.clipboard.read();
    
        let pasted,
            contentType;

        if (pasteHtml) {
            pasted = clipboardContent.find(i => i.types.includes('text/html'));
            contentType = 'text/html';
        }

        if (!pasted) {
            pasted = clipboardContent.find(i => i.types.includes('text/plain'));
            contentType = 'text/plain';

            if (!pasted)
                return;
        }

        selection.deleteFromDocument();

        const isForward = selection.direction !== 'backward';
        let node = isForward ? selection.anchorNode : selection.focusNode,
            offset = isForward ? selection.anchorOffset : selection.focusOffset;

        const currentBlock = this.#getBlockElement(node);
        const currentBlockTag = currentBlock.localName;

        if (node === textBox || node === currentBlock) {
            node = document.createTextNode('');
            offset = 0;

            if (currentBlock.childNodes.length === 1 && currentBlock.innerHTML === '<br>')
                currentBlock.replaceChildren(node);
            else
                currentBlock.appendChild(node);
        }

        let text = await (await pasted.getType(contentType)).text();

        if (contentType === 'text/plain') {
            const textNode = document.createTextNode(text);
            const range = document.createRange();
            range.setStart(node, offset);
            range.insertNode(textNode);
            return;
        }

        text = text.replaceAll(regexDisallowedAttributes, '')
            .replaceAll(regexIndentations, '')
            .replaceAll(regexDisallowedElements, '');

        const textRows = splitIntoContainerRows(text);

        if (!textRows[0].tag || textRows[0].tag === currentBlockTag)
            fillFirstContainer(textRows, node, offset);

        if (textRows.length === 0)
            return;

        const lastContainer = this.#addParagraphBreak(selection.anchorNode, selection.anchorOffset);
        const originalLength = lastContainer.textContent.length;

        const lastTag = textRows[textRows.length - 1].tag;
        if (!lastTag || lastTag === currentBlockTag)
            fillLastContainer(textRows, lastContainer);

        fillRemainingContainers(textRows, lastContainer, originalLength);
    }

    /**
     * Replaces an element with one with a new tag that takes the old element's children
     * 
     * @param {HTMLElement} element 
     * @param {string} newTag 
     * @returns {HTMLElement}
     */
    #replaceElement(element, newTag) {
        if (element.localName === newTag)
            return element;

        const newElement = document.createElement(newTag);
        newElement.replaceChildren(...element.childNodes);
        element.replaceWith(newElement);

        return newElement;
    }

    #setupPanelOptions() {
        this.#optionsButtons['delete'].addEventListener('click', () => this.#optionDelete());

        for (const attribute in this.#optionsButtons) {
            if (attribute === 'delete')
                continue;

            const button = this.#optionsButtons[attribute];
            const form = button.nextElementSibling;
            button.addEventListener('click', () => form.hidden = !form.hidden);

            /** @type {HTMLInputElement} */
            const primaryField = form.firstElementChild;

            switch (primaryField.type) {
                case 'text':
                    primaryField.addEventListener('input', () => {
                        if (!primaryField.value.length) {
                            this.#optionsElement.removeAttribute(attribute);
                            return;
                        }

                        this.#optionsElement.setAttribute(attribute, primaryField.value);
                    });
                    break;

                case 'number':
                    const select = primaryField.nextElementSibling;
                    
                    primaryField.addEventListener('input', () => {
                        if (!primaryField.value.length) {
                            this.#optionsElement.removeAttribute(attribute);
                            return;
                        }

                        const suffix = select ? select.value : '';
                        this.#optionsElement.setAttribute(attribute, primaryField.value + suffix);

                    });

                    select?.addEventListener('change', () => {
                        if (!primaryField.value.length) {
                            this.#optionsElement.removeAttribute(attribute);
                            return;
                        }

                        this.#optionsElement.setAttribute(attribute, primaryField.value + select.value);
                    });
                    break;

                case 'checkbox':
                    primaryField.addEventListener('change', () => {
                        this.#optionsElement.toggleAttribute(attribute, primaryField.checked);
                    });
                    break;
            }
        }
    }

    /**
     * Handle keydown events for the text editor
     * @param {Event} event 
     */
    #textboxKeydown(event) {
        const textBox = this.#textBox;
        const keyUpper = event.key.toUpperCase();

        const selectionData = new SelectionData(window.getSelection());

        const selectionNode = selectionData.startNode;
        if (keyUpper === 'BACKSPACE' && selectionNode.nodeType === Node.ELEMENT_NODE) {
            selectionData.isCollapsed = true;
            selectionData.startNode = selectionData.endNode = selectionNode.previousSibling ?? selectionNode.parentNode;
            selectionData.startOffset = selectionData.endOffset = selectionNode.previousSibling
                ? ( selectionNode.previousSibling.nodeType === Node.TEXT_NODE
                    ? selectionNode.textContent.length
                    : 1
                )
                : 0
        }
        this.#undo.saveData(textBox, selectionData);

        if (defaultBehaviorKeys.some(k => k === keyUpper))
            return;

        if (!this.#hasKeyMods(event, TextEditorComponent.#keyMods.ctrl))
            return;

        event.preventDefault();

        switch (keyUpper) {
            case 'V':
                this.#paste();
                return;

            case 'Z':
                this.#undo.undo(textBox);
                return;

            case 'Y':
                this.#undo.redo(textBox);
                return;
        }

        const button = this.#tagButtons.find(b => b.dataset.shortcut?.toUpperCase() === keyUpper);

        if (button)
            this.#toggleTag({ name: button.dataset.tag.toLowerCase() });
    }

    /** @param {HTMLButtonElement} button  */
    #toggleBlockAttribute(button) {
        const attribute = button?.dataset.blockAttribute?.toLowerCase();

        if (!attribute)
            return;

        const textBox = this.#textBox;
        const selectionData = new SelectionData(getSelection());
        
        if (!textBox.contains(selectionData.startNode) || !textBox.contains(selectionData.endNode))
            return;

        const textNodes = this.#getTextNodesFromSelection(selectionData);

        if (!textNodes)
            return;

        const blockElements = [...new Set(
            textNodes.map(node => this.#getBlockElement(node))
        )];

        const isAlign = textAlignAttributes.includes(attribute);

        for (const block of blockElements) {
            const hasAttribute = block.hasAttribute(attribute);

            if (hasAttribute) {
                block.removeAttribute(attribute);
                continue;
            }

            if (isAlign) {
                textAlignAttributes.forEach(
                    attr => block.toggleAttribute(attr, attr === attribute)
                );
                continue;
            }

            block.toggleAttribute(attribute, true);
        }

        this.#onSelectionChange();
    }

    /**
     * Add or remove one or more tags of the specified type
     * 
     * @param {{name: string, content: string, attributes: {}, dataset: {}}} tagInfo
     */
    #toggleTag(tagInfo) {
        const textBox = this.#textBox;
        const selectionData = new SelectionData(window.getSelection());
        tagInfo.name = tagInfo.name;

        if (!textBox.contains(selectionData.startNode) || !textBox.contains(selectionData.endNode))
            return;

        this.#undo.add(textBox);

        const selectedTextNodes = this.#getTextNodesFromSelection(selectionData);

        if (this.#isBlockType(tagInfo.name)) {
            if (selectedTextNodes.length < 1) {
                this.#replaceElement(this.#getBlockElement(selectionData.startNode, tagInfo.name), tagInfo.name);
            }
            else {
                const blockMatches = new Set(selectedTextNodes.map(textNode => this.#getBlockElement(textNode, tagInfo.name)));

                for (const match of blockMatches) {
                    this.#replaceElement(match, tagInfo.name);
                }
            }
        }
        else {
            if (selectedTextNodes.length < 1) {
                this.#insertContentElement(tagInfo, selectionData);
            }
            else {
                const ancestorMatches = selectedTextNodes.map(n => this.#getMatchingAncestor(n, tagInfo.name));
                const noMatches = ancestorMatches.every(match => !match);

                switch (noMatches) {
                    case true:
                        this.#applyContentTag(selectedTextNodes, tagInfo, selectionData);
                        break;
                
                    case false:
                        const actualMatches = ancestorMatches.filter(match => match !== false);

                        if (actualMatches.length === selectedTextNodes.length) {
                            this.#extractSelectionFromTags(selectedTextNodes, actualMatches, selectionData);
                            break;
                        }

                        this.#applyContentTag(selectedTextNodes, tagInfo, selectionData);
                        break;
                }
            }
        }

        this.#makeSelection(selectionData);
    }
};

customElements.define('text-editor-component', TextEditorComponent);

/* Non-elemental components */


/* IMPORT: ./components/non-elemental/mobile-menu.js */

const html = document.querySelector(':root');
const body = document.querySelector('body');
const mobileMenu = document.querySelector('#mobile-menu');
const menuButton = mobileMenu.querySelector('#mobile-menu-button');
const animatedSvgParts = Array.from(menuButton.querySelectorAll('svg *[style]'));
const menuButtonFrame = menuButton.querySelector('#svg-rect-frame');
const menuContents = mobileMenu.querySelector('#mobile-menu-contents');
const menuItems = Array.from(menuContents.querySelectorAll('a[href]'));

window.addEventListener('resize', () =>
    menuContents.classList.contains('shown') && closeMobileMenu()
);

menuContents.addEventListener('click', (e) => e.stopPropagation());

menuContents.addEventListener('animationend', (event) => {
    const animationName = event.animationName;

    switch (animationName) {
        case 'hide-mobile-menu':
            event.target.classList.add('hidden');
            event.target.classList.remove('hide-mobile-menu');
            break;
        
        case 'show-mobile-menu':
            event.target.classList.add('shown');
            event.target.classList.remove('show-mobile-menu');
            break;

        default:
            event.stopPropagation();
            break;
    }
});

const KEYCODE_TAB = 9;
function menuFocusTrap(e) {
    if ( !(e.key === 'Tab' || e.keyCode === KEYCODE_TAB))
        return;

    const checkIndex = e.shiftKey ? 0 : menuItems.length-1;
    const targetIndex = e.shiftKey ? menuItems.length-1 : 0;

    if (document.activeElement === menuItems[checkIndex]
        || document.activeElement === menuButton
    ) {
        menuItems[targetIndex].focus();
        e.preventDefault();
        return;
    }
}

let hoverAnimation = false;
let activated = false;
menuButtonFrame.addEventListener('mouseover', () => buttonMouseOver());
menuButtonFrame.addEventListener('focus', () => buttonMouseOver());
menuButtonFrame.addEventListener('mouseout', () => buttonMouseOut());
menuButtonFrame.addEventListener('blur', () => buttonMouseOut());

function buttonMouseOver() {
    if (hoverAnimation)
        return;

    hoverAnimation = true;

    if (menuButton.classList.contains('reverting'));
        animatedSvgParts.forEach(part => 
            part.style.cssText = part.style.cssText.replace('third', 'first'));
    
    menuButton.classList.add('animating');
    menuButton.classList.remove('reverting');
    menuButton.addEventListener('animationend', () => {
        if (activated) {
            animatedSvgParts.forEach(part => 
                part.style.cssText = part.style.cssText.replace('first', 'second'));
            menuButton.classList.add('active');
            menuButton.classList.remove('animating');
        }

        hoverAnimation = false;
    }, {once: true});
}

function buttonMouseOut() {
    if (activated)
        return;

    menuButton.classList.remove('animating');
    hoverAnimation = false;
}

function openMobileMenu(e) {
    if (menuContents.classList.contains('hidden')) {
        e.stopPropagation();
        
        if (hoverAnimation) {
            activated = true;
        }
        else if (menuButton.classList.contains('animating')) {
            animatedSvgParts.forEach(part => 
                part.style.cssText = part.style.cssText.replace('first', 'second'));
            menuButton.classList.add('active');
            menuButton.classList.remove('animating');
        }
        else {
            activated = true;
            buttonMouseOver();
        }

        menuContents.classList.remove('hidden');
        menuContents.classList.add('show-mobile-menu');
        body.classList.add('fixed');
        body.classList.add('pointer-events-none');
        body.addEventListener('keydown', menuFocusTrap);

        html.addEventListener('click', () => 
            closeMobileMenu(), {once: true}
        );
    }
}

function closeMobileMenu() {
    if (menuContents.classList.contains('shown')) {
        activated = false;
        animatedSvgParts.forEach(part => 
            part.style.cssText = part.style.cssText.replace('second', 'third'));
        menuButton.classList.add('reverting');
        menuButton.classList.remove('active');
        menuContents.classList.remove('shown');
        menuContents.classList.add('hide-mobile-menu');
        body.classList.remove('fixed');
        body.classList.remove('pointer-events-none');
        body.removeEventListener('keydown', menuFocusTrap);
    }
}


/* IMPORT: ./components/non-elemental/sub-menu.js */

const menuButtons = Array.from(document.querySelectorAll('[id^="menu-button-"]'));
const subMenus = Array.from(document.querySelectorAll('[id^="submenu-"]'));
let activeSubmenuId = -1;

subMenus.forEach(submenu => {
    submenu.addEventListener('animationend', (event) => {
        const animationName = event.animationName;

        switch (animationName) {
            case 'hide-menu':
                event.target.classList.add('hidden');
                event.target.classList.remove('hide-menu');
                showSubMenu();
                break;

            case 'show-menu':
                event.target.classList.remove('show-menu');
                break;

            default:
                event.stopPropagation();
                break;
        }

    });
});

function toggleSubMenu(id, btn) {
    if (isNaN(id)) return;

    activeSubmenuId = id === activeSubmenuId
        ? -1
        : id;

    menuButtons.forEach(menuBtn => menuBtn.classList.remove('selected'));
    
    if (activeSubmenuId >= 0)
        btn.classList.add('selected')

    const submenusToClose = subMenus.filter(
        submenu => submenu.id !== `submenu-${activeSubmenuId}`
        && submenu.classList.contains('hidden') == false
        && submenu.classList.contains('hide-menu') == false
    );

    if (submenusToClose.length > 0) {
        submenusToClose.forEach(submenu => submenu.classList.add('hide-menu'));
        return;
    }

    showSubMenu();
    
}

function showSubMenu() {
    if (activeSubmenuId < 0) return;

    const submenuToOpen = subMenus.find(submenu => submenu.id === `submenu-${activeSubmenuId}`);
    submenuToOpen?.classList.add('show-menu');
    submenuToOpen?.classList.remove('hidden');
}