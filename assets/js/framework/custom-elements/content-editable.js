import ContentClipboardManager from "/js/utilities/content-clipboard-manager.js";
import ContentLinkElement from "/js/custom-elements/content-editor/content-link-element.js";
import ContentTextFormatter from "/js/utilities/content-text-formatter.js";
import ContentToolbarElement from "/js/custom-elements/content-editor/content-toolbar-element.js";
import ModifierKeys from "/js/utilities/modifier-keys.utility.js";
import SVG from "/js/utilities/svg.utility.js";
import { firstCharToUpperCase } from "/js/utilities/string.utility.js";
import { modalPopupComponent } from "/js/components/modal-popup-component.js";

export default class ContentEditable extends HTMLElement {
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
        if (selection.anchorNode === this.#content) {
            let lastChild = this.#content.lastChild;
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

    /**
     * @param {object} param0
     * @param {{title: string, symbolId: string}} param0.defaultState
     * @param {{title: string, symbolId: string}} [param0.activeState]
     * @param {(event: PointerEvent) => void} param0.onClick 
     * @param {HTMLElement} [param0.group]
     * @returns {HTMLButtonElement}
     */
    #attachNewSvgButton({ defaultState, activeState, onClick, group } = {}) {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = defaultState.title;
        button.ariaLabel = defaultState.title;
        button.addEventListener('click', onClick);

        const defaultSvg = SVG.fromSymbol(defaultState.symbolId)
        const svgs = [ defaultSvg ];

        if (activeState?.title && activeState?.symbolId) {
            const activeSvg = SVG.fromSymbol(activeState.symbolId);

            if (activeSvg) {
                svgs.push(activeSvg);
                defaultSvg.classList.add('inactive-content');
                activeSvg.classList.add('active-content');
            }

            button.dataset.titleActive = activeState.title;
            button.dataset.titleInactive = defaultState.title;
        }

        button.append(...svgs);
        (group || this.#toolbar).append(button);
        return button;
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

        tagButtons['b'] = this.#attachNewSvgButton({
            defaultState: {title: 'Bold (Ctrl + B)', symbolId: '#svg-text-bold'},
            onClick: () => this.#formatter.toggleTag('b'),
            group: formatting
        });
        tagButtons['i'] = this.#attachNewSvgButton({
            defaultState: {title: 'Italics (Ctrl + I)', symbolId: '#svg-text-italics'},
            onClick: () => this.#formatter.toggleTag('i'),
            group: formatting
        });
        tagButtons['u'] = this.#attachNewSvgButton({
            defaultState: {title: 'Underline (Ctrl + U)', symbolId: '#svg-text-underline'},
            onClick: () => this.#formatter.toggleTag('u'),
            group: formatting
        });
        tagButtons['s'] = this.#attachNewSvgButton({
            defaultState: {title: 'Strikethrough', symbolId: '#svg-text-strikethrough'},
            onClick: () => this.#formatter.toggleTag('s'),
            group: formatting
        });

        this.#toolbar.append(formatting);

        if (!this.#advancedMode)
            return;

        const links = document.createElement('toolbar-group');

        this.#attachNewSvgButton({
            defaultState: {title: 'Add link', symbolId: '#svg-link-add'},
            activeState: {title: 'Remove link', symbolId: '#svg-link-remove'},
            onClick: () => this.#createLink(),
            group: links
        });

        this.#toolbar.append(links);
        const clipboard = document.createElement('toolbar-group');

        this.#attachNewSvgButton({
            defaultState: {title: 'Cut (Ctrl + X)', symbolId: '#svg-content-cut'},
            onClick: () => this.#clipboard.cut(),
            group: clipboard
        });
        this.#attachNewSvgButton({
            defaultState: {title: 'Copy (Ctrl + C)', symbolId: '#svg-content-copy'},
            onClick: () => this.#clipboard.copy(),
            group: clipboard
        });
        this.#attachNewSvgButton({
            defaultState: {title: 'Paste (Ctrl + V)\nShift click: paste unformatted (Ctrl + Shift + V)', symbolId: '#svg-content-paste'},
            onClick: () => this.#clipboard.paste(),
            group: clipboard
        });

        this.#toolbar.append(clipboard);
    }
}