import ContentTextFormatter from "/js/utilities/content-text-formatter.js";
import ModifierKeys from "/js/utilities/modifier-keys.utility.js";
import SVG from "/js/utilities/svg.utility.js";
import { modalPopupComponent } from "/js/components/modal-popup-component.js";

export default class ContentLinkElement extends HTMLElement {
    #shadowroot;
    #content;
    #iconWrapper;
    #textWrapper;

    /** @type {ContentTextFormatter} */ #formatter = null;
    #formatterSubContainer = null;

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
        
        let parent = this.parentElement;
        while (parent) {
            if (parent instanceof ContentEditable) {
                this.#formatter = parent.formatter;
                break;
            }
            parent = parent.parentElement;
        }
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
                        { type: 'primary', text: 'Save', callbackFn: (formData) => { // When there are text inputs, one button must be the "press enter" option

                        } },
                        { type: 'default', text: 'Cancel', noValidation: true } // Option to specify this as the "click outside" option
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