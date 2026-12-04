import ModifierKeys from "/js/utilities/modifier-keys.utility.js";
import { modalPopupComponent } from "/js/components/modal-popup-component.js";
import SVG from "/js/utilities/svg.utility.js";

export default class ContentLinkElement extends HTMLElement {
    #shadowroot;
    #content;
    #iconWrapper;
    #textWrapper;

    #mutationObserver;

    constructor() {
        super();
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

        this.#mutationObserver = new MutationObserver(() => {
            this.#textWrapper.replaceChildren(...this.cloneNode(true).childNodes);
        });
        this.#mutationObserver.observe(
            this, {
                characterData: true,
                childList: true,
                subtree: true
            }
        );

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
        `);
        this.#shadowroot.adoptedStyleSheets.push(stylesheet);
    }

    connectedCallback() {
        this.tabIndex = 0;
        this.#textWrapper.title = 'Click to edit. Ctrl + click to open link.';
        this.#textWrapper.ariaLabel = this.#textWrapper.title;
    }

    disconnectedCallback() {}

    /** @param {PointerEvent} event  */
    #onClick(event) {
        /* TODO:
            Implement light contenteditable functionality.
            Exclude the actual ContentEditable's link button from the tagButtons collection,
                as it can't detect when it should be considered active
            Send an event to handle that instead

        */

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
}

customElements.define('content-link', ContentLinkElement);