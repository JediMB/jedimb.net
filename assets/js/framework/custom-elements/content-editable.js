import ContentClipboardManager from "/js/utilities/content-clipboard-manager.js";
import ContentTextFormatter from "/js/utilities/content-text-formatter.js";
import ContentToolbarElement from "/js/custom-elements/content-editor/content-toolbar-element.js";
import ModifierKeys from "/js/utilities/modifier-keys.utility.js";
import { firstCharToUpperCase } from "/js/utilities/string.utility.js";
import { modalPopupComponent } from "/js/components/modal-popup-component.js";

export default class ContentEditable extends HTMLElement {
    static INHERIT = Object.freeze('inherit');
    static TRUE = Object.freeze('true');
    static FALSE = Object.freeze('false');
    static PLAINTEXT_ONLY = Object.freeze('plaintext-only');

    #clipboard;
    /** @type {HTMLElement} */ #content;
    /** @type {HTMLElement} */ #editable;
    #formatter;
    #placeholderStyleSheet;
    #shadowRoot;

    #toolbar;
    /** @type {Object.<string, HTMLButtonElement>} */
    #tagButtons = {};

    #blurDisabled = false;
    #allowedContentTypes;
    #subContentType;
    /** @type {string[]} */ #validInlineTags = [];

    /** The localName of the content element */
    get contentType() { return this.#content.localName; }

    /**
     * @param {string[]} contentTypes Allowed types (localNames) of the content element
     * @param  {string|null} [subContentType] One or more children of this type are needed in the content element
     */
    constructor(contentTypes, subContentType = null) {
        super();
        this.#handleKeyboardCommands = this.#handleKeyboardCommands.bind(this);
        this.#handleSelectionChange = this.#handleSelectionChange.bind(this);

        this.#allowedContentTypes = [...contentTypes];
        this.#subContentType = subContentType || null;

        this.#shadowRoot = this.attachShadow({ mode: 'closed' });
        this.setType(contentTypes[0]);
        this.#shadowRoot.append(this.#content);

        this.#formatter = new ContentTextFormatter(this.#content);
        this.#clipboard = new ContentClipboardManager(this.#content, this.#validInlineTags);

        this.#toolbar = document.createElement('editable-toolbar');
        this.#shadowRoot.append(this.#toolbar);
        this.#setupToolbar();

        const cssSVG = this.#symbolToSvg('#svg-link', '1em', '1em').outerHTML
            .replaceAll(/\s{2,}/g, '')
            .replaceAll('\n', '')
            .replaceAll('<', '%3C')
            .replaceAll('>', '%3E');

        this._addCSS(`
            :focus-visible,
            :-moz-focusring {
                --_focus-color: var(--clr-primary-dark);
                outline: var(--_focus-width) var(--_focus-style) var(--_focus-color);
            }

            :host {
                cursor: default;
            }

            a[data-href] {
                color: var(--clr-link);
                cursor: pointer;

                &:visited {
                    color: var(--clr-link-visited);
                }

                &:hover,
                &:focus-visible {
                    color: var(--clr-link-hover);
                    text-decoration: underline;

                    &::before {
                        content: url('data:image/svg+xml,${cssSVG}');
                    }
                }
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
                width: fit-content;
                height: fit-content;
                padding: var(--size-s);
                gap: var(--size-xs);
            }

            editable-toolbar:focus-within,
            :is(${this.#allowedContentTypes.join(', ')}):focus-within + editable-toolbar {
                display: block flex;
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

    /** @param {DocumentFragment|null} fragment  */
    appendDocumentFragment(fragment) {
        if (!fragment)
            return;

        if (!(fragment instanceof DocumentFragment))
            return console.error('Parameter fragment is not a document fragment');

        this.#content.append(fragment);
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
            if (event.target instanceof HTMLAnchorElement && event.target.dataset.href) {
                if (ModifierKeys.inEvent(event, ModifierKeys.CTRL))
                    window.open(event.target.dataset.href, '_blank');
            }

            if (!this.#subContentType)
                return this.#activate();
            
            const childTarget = Array.from(this.#content.children).find(element => element.contains(event.target));

            if (childTarget !== this.#editable)
                this.#focusWithin(childTarget);
        });

        content.addEventListener('keypress', event => {
            event.stopPropagation();

            if (!this.#subContentType)    
                return this.#activate();
            
            const childTarget = Array.from(this.#content.children).find(element => element.contains(event.target));
            
            if (childTarget !== this.#editable)
                this.#focusWithin(childTarget);
        });

        this.addEventListener('blur', event => {
            event.stopPropagation();
            if (this.#blurDisabled)
                return;

            this.#deactivate();
        });

        if (this.#content?.childNodes.length)
            content.append(...this.#content.childNodes);
        else if (this.#subContentType)
            content.append(document.createElement(this.#subContentType));

        this.#content?.replaceWith(content);
        this.#content = content;
    }

    /** @param {string[]} validInlineTags  */
    setValidInlineTags(validInlineTags) {
        this.#validInlineTags = [...validInlineTags];
        this.#clipboard.setValidInlineTags(validInlineTags);
    }

    /** @param {string} css */
    _addCSS(css) {
        const stylesheet = new CSSStyleSheet();
        stylesheet.replaceSync(css);
        this.#shadowRoot.adoptedStyleSheets.push(stylesheet);
    }

    /** @param {HTMLElement} [element=null]  */
    #activate(element = null) {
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
        
        const subContainer = this.#subContentType ? newEditable : null;
        this.#clipboard.setSubContainer(subContainer);
        this.#formatter.setSubContainer(subContainer);
        
        document.addEventListener('selectionchange', this.#handleSelectionChange);
        newEditable.addEventListener('keydown', this.#handleKeyboardCommands);
    }

    /**
     * @param {{title: string, symbolId: string}} defaultState
     * @param {{title: string, symbolId: string}} activeState
     * @returns {HTMLButtonElement}
     */
    #attachNewSvgButton(defaultState, activeState = null) {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = defaultState.title;
        button.ariaLabel = defaultState.title;

        const defaultSvg = this.#symbolToSvg(defaultState.symbolId)
        const svgs = [ defaultSvg ];

        if (activeState?.title && activeState?.symbolId) {
            const activeSvg = this.#symbolToSvg(activeState.symbolId);

            if (activeSvg) {
                svgs.push(activeSvg);
                defaultSvg.classList.add('inactive-content');
                activeSvg.classList.add('active-content');
            }

            button.dataset.titleActive = activeState.title;
            button.dataset.titleInactive = defaultState.title;
        }

        button.append(...svgs);
        this.#toolbar.append(button);
        return button;
    }

    #deactivate() {
        const editable = this.#editable;

        if (!editable)
            return;

        this.#editable = null;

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

            element.querySelectorAll(element.localName)
                .forEach(match => match.replaceWith(...match.childNodes));

            while (element.localName === element.nextElementSibling?.localName) {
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

        this.#activate(element);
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
        /*
            TODO:
            - Separated categories for either formatting the text or modifying the block element
            - Dropdown that lets you choose between the different content types
            - A-links!
        */

        const tagButtons = this.#tagButtons;

        tagButtons['b'] = this.#attachNewSvgButton({title: 'Bold (Ctrl + B)', symbolId: '#svg-text-bold'});
        tagButtons['b'].addEventListener('click', () => this.#formatter.toggleTag('b'));

        tagButtons['i'] = this.#attachNewSvgButton({title: 'Italics (Ctrl + I)', symbolId: '#svg-text-italics'});
        tagButtons['i'].addEventListener('click', () => this.#formatter.toggleTag('i'));

        tagButtons['u'] = this.#attachNewSvgButton({title: 'Underline (Ctrl + U)', symbolId: '#svg-text-underline'})
        tagButtons['u'].addEventListener('click', () => this.#formatter.toggleTag('u'));

        tagButtons['s'] = this.#attachNewSvgButton({title: 'Strikethrough', symbolId: '#svg-text-strikethrough'})
        tagButtons['s'].addEventListener('click', () => this.#formatter.toggleTag('s'));

        tagButtons['a'] = this.#attachNewSvgButton(
            {title: 'Add link', symbolId: '#svg-link-add'},
            {title: 'Remove link', symbolId: '#svg-link-remove'});
        tagButtons['a'].addEventListener('click', () => {
            if (!this.#editable.textContent.trim())
                return;

            if (tagButtons['a'].classList.contains('active')) {
                this.#formatter.toggleTag('a');
                return;
            }

            const selection = getSelection();
            let savedRange = null;

            if (selection.isCollapsed && this.#formatter.isInsideAWord(selection)) {
                savedRange = selection.getRangeAt(0);
                this.#formatter.selectWord(selection);
            }

            if (!selection.toString().trim())
                return;

            const ranges = this.#formatter.getRanges(selection);

            this.#blurDisabled = true;
            // TODO: Replace 'a[href]' elements with 'content-link' custom elements, that set themselves up with appropriate event listeners
            modalPopupComponent.create({
                title: 'Add link',
                inputs: [
                    { type: 'text', labelText: 'Link:', name: 'url' },
                    { type: 'text', labelText: 'Title:', name: 'title' }
                ],
                buttons: [
                    { type: 'primary', text: 'Add', callbackFn: (inputData) => {
                        selection.removeAllRanges();
                        for (const range of ranges)
                            selection.addRange(range);

                        this.#formatter.formatSelection(selection, 'a', {
                            'data-href': inputData.get('url').toString(),
                            'data-title': inputData.get('title').toString(),
                            'data-aria-label': inputData.get('title').toString(),
                            'tabindex': '0',
                            title: 'Hold ctrl and click to open link',
                            'aria-label': 'Hold ctrl and click or press enter to open link'
                        });
                        this.#blurDisabled = false;
                    } },
                    { type: 'default', text: 'Cancel', noValidation: true, callbackFn: (_) => {
                        selection.removeAllRanges();
                        selection.addRange(savedRange);
                        this.#blurDisabled = false;
                    } }
                ]
            });
        });

        this.#attachNewSvgButton({title: 'Cut (Ctrl + X)', symbolId: '#svg-content-cut'})
            .addEventListener('click', () => this.#clipboard.cut());
        this.#attachNewSvgButton({title: 'Copy (Ctrl + C)', symbolId: '#svg-content-copy'})
            .addEventListener('click', () => this.#clipboard.copy());
        this.#attachNewSvgButton({title: 'Paste (Ctrl + V)\nShift click: paste unformatted (Ctrl + Shift + V)', symbolId: '#svg-content-paste'})
            .addEventListener('click', () => this.#clipboard.paste());
    }

    /**
     * @param {string} symbolId 
     * @param {string} [width='2em'] 
     * @param {string} [height='2em'] 
     * @returns {SVGSVGElement|null}
     */
    #symbolToSvg(symbolId, width = '2em', height = '2em') {
        /** @type {SVGSymbolElement} */
        const symbol = document.querySelector(
            symbolId[0] === '#' ? symbolId : `#${symbolId}`
        );

        if (symbol?.localName !== 'symbol')
            return null;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svg.setAttribute('width', width);
        svg.setAttribute('height', height);

        for (const {localName, value} of symbol.attributes)
            localName !== 'id' && svg.setAttribute(localName, value);

        svg.innerHTML = symbol.innerHTML;

        return svg;
    }
}