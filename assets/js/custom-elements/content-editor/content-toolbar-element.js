import ContentContainerElement from "/js/custom-elements/content-editor/content-container-element.js";
import Emitter from "/js/utilities/emitter.js";
import SVG from "/js/utilities/svg.utility.js";

export default class ContentToolbarElement extends HTMLElement {
    /** @type {ShadowRoot} */ #shadowRoot;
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

    constructor() { super(); }

    connectedCallback() {
        if (this.#shadowRoot) {
            this.updateConfiguration();
            return;
        }

        this.#shadowRoot = this.attachShadow({ mode: 'closed'});

        const labels = this.#labels.getValue();

        if (!labels)
            return console.error('Content Toolbar button labels not set when connected to DOM');
        
        this.#btnContainer = this.#attachNewSvgButton({title: labels.content.create, symbolId: '#svg-add-box'});
        this.#addClickEvent(this.#btnContainer, 'content-add');

        const heading = labels.heading;
        this.#btnHeadings = [
            this.#attachNewSvgButton({title: heading.replace('%n', 2), symbolId: '#svg-heading-2'}),
            this.#attachNewSvgButton({title: heading.replace('%n', 3), symbolId: '#svg-heading-3'}),
            this.#attachNewSvgButton({title: heading.replace('%n', 4), symbolId: '#svg-heading-4'}),
            this.#attachNewSvgButton({title: heading.replace('%n', 5), symbolId: '#svg-heading-5'}),
            this.#attachNewSvgButton({title: heading.replace('%n', 6), symbolId: '#svg-heading-6'})
        ];
        this.#btnHeadings.forEach(btn => this.#addClickEvent(btn, 'content-heading'));

        this.#btnText = this.#attachNewSvgButton({title: labels.text, symbolId: '#svg-text-snippet'});
        this.#addClickEvent(this.#btnText, 'content-text');

        this.#btnListUnordered = this.#attachNewSvgButton({title: labels.list.unordered, symbolId: '#svg-list-unordered' });
        this.#addClickEvent(this.#btnListUnordered, 'content-list', () => ({ type: 'ul' }));
        this.#btnListOrdered = this.#attachNewSvgButton({title: labels.list.ordered, symbolId: '#svg-list-ordered'});
        this.#addClickEvent(this.#btnListOrdered, 'content-list', () => ({ type: 'ol' }));
        
        this.#btnTable = this.#attachNewSvgButton({title: labels.table, symbolId: '#svg-table'});
        this.#addClickEvent(this.#btnTable, 'content-table');

        this.#btnDirection = this.#attachNewSvgButton(
            {title: labels.content.columns, symbolId: '#svg-content-columns'},
            {title: labels.content.rows, symbolId: '#svg-content-rows'}
        );
        this.#btnDirection.addEventListener('click', () => {
            if (!(this.parentElement instanceof ContentContainerElement))
                return;

            const newMode = this.parentElement.toggleContentDirection();
            this.#updateBtnDirection(newMode === 'row');
        });

        this.#btnRemove = this.#attachNewSvgButton({title: labels.content.remove, symbolId: '#svg-delete'});
        this.#addClickEvent(this.#btnRemove, 'content-remove');

        this.#btnDivider = this.#attachNewSvgButton({title: labels.content.divider, symbolId: '#svg-page-break'});
        this.#addClickEvent(this.#btnDivider, 'content-divide');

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
     * @param {HTMLButtonElement} button 
     * @param {string} eventName 
     * @param {() => any} [detail] Returns the value that goes into the detail property
     */
    #addClickEvent(button, eventName, detail = null) {
        button.addEventListener('click', () =>
            this.dispatchEvent(new CustomEvent(eventName, {
                bubbles: true,
                detail: detail?.call(this)
            }))
        );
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

        const defaultSvg = SVG.fromSymbol(defaultState.symbolId);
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
        this.#shadowRoot.append(button);
        return button;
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