import ModifierKeys from "/js/utilities/modifier-keys.utility.js";
import { modalPopupComponent } from "/js/components/modal-popup-component.js";
import SVG from "/js/utilities/svg.utility.js";

export default class ContentLinkElement extends HTMLElement {
    #shadowroot;
    #content;
    #iconWrapper;
    #textWrapper;

    constructor() {
        super();
        this.#onIconClick = this.#onIconClick.bind(this);
        this.#onTextBlur = this.#onTextBlur.bind(this);
        this.#onClick = this.#onClick.bind(this);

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

        this.#iconWrapper.addEventListener('click', this.#onIconClick);
        this.addEventListener('click', this.#onClick);
        this.#textWrapper.addEventListener('blur', this.#onTextBlur);
        // TODO: keypress and keydown event listeners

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
            .content:hover { padding-inline-end: 0.5em; }

            .svg {
                overflow: hidden;
                width: 0;
                opacity: 0;
                transition-property: width, opacity;
                transition-duration: 0.1s, 0.25s;
            }
            .content:hover .svg {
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
        this.tabIndex = 0;
        this.#iconWrapper.title = 'Click to edit link properties. Ctrl + click to open hyperlink.'
        this.#textWrapper.title = 'Click to edit link text. Ctrl + click to open hyperlink.';
        this.#textWrapper.ariaLabel = this.#textWrapper.title;
        this.#textWrapper.replaceChildren(...this.cloneNode(true).childNodes);
    }

    disconnectedCallback() {}

    /** @param {PointerEvent} event  */
    #onIconClick = (event) => {
        event.stopPropagation();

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
                modalPopupComponent.create({
                    title: 'Edit link',
                    inputs: [
                        { type: 'text', labelText: 'Text:', name: 'text', value: this.#textWrapper.innerHTML }, // content-text element?
                        { type: 'url', labelText: 'Link:', name: 'url', value: this.dataset.href },
                        { type: 'text', labelText: 'Title:', name: 'title', value: this.dataset.title }
                    ],
                    buttons: [
                        { type: 'warn', text: 'Remove', noValidation: true, callbackFn: () => {

                        } },
                        { type: 'primary', text: 'Save', callbackFn: (formData) => { // When there are text inputs, one button must be the "press enter" option

                        } },
                        { type: 'default', text: 'Cancel', noValidation: true } // Option to specify this as the "click outside" option
                    ]
                });
                break;
        }

    }

    /** @param {FocusEvent} event  */
    #onTextBlur = () => {
        this.dispatchEvent(new CustomEvent('content-link', {
            bubbles: true,
            detail: false
        }));

        if (!this.#textWrapper.textContent.trim())
            this.remove();

        this.replaceChildren(...this.#textWrapper.cloneNode(true).childNodes);

        this.#textWrapper.contentEditable = 'inherit';
    }

    /** @param {PointerEvent} event  */
    #onClick = (event) => {
        event.stopPropagation();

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
                if (this.#textWrapper.contentEditable === 'true')
                    return;

                this.dispatchEvent(new CustomEvent('content-link', {
                    bubbles: true,
                    detail: true
                }));
                this.#textWrapper.contentEditable = 'true';
                this.#textWrapper.focus();
                break;
        }
    }
}

customElements.define('content-link', ContentLinkElement);