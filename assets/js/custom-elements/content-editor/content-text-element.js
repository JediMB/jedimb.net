import ContentEditable from "/js/framework/custom-elements/content-editable.js";

export default class ContentTextElement extends ContentEditable {
    constructor() { super(['div', 'p']); }

    connectedCallback() { super.connectedCallback(); }

    disconnectedCallback() { super.disconnectedCallback(); }

    /** @param {'div'|'p'} localName  */
    setType(localName) { super.setType(localName); }
}

customElements.define('content-text', ContentTextElement);