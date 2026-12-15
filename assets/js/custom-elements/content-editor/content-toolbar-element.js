import ContentContainerElement from "/js/custom-elements/content-editor/content-container-element.js";
import Emitter from "/js/utilities/emitter.js";
import SVG from "/js/utilities/svg.utility.js";

export default class ContentToolbarElement extends HTMLElement {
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