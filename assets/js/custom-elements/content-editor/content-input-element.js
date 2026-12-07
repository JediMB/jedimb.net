import ContentEditable from "/js/framework/custom-elements/content-editable.js";

export default class ContentInputElement extends ContentEditable {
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