import ContentEditable from "/js/framework/custom-elements/content-editable.js";

export default class ContentTextElement extends ContentEditable {
    constructor() { super(['div', 'p']); }

    connectedCallback() {}

    disconnectedCallback() {}
}

customElements.define('content-text', ContentTextElement);