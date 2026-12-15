export default class ModalPopupComponent extends HTMLElement {
    /** @type {HTMLTemplateElement} */ #template;
    /** @type {HTMLButtonElement[]} */ #focusTargets = [];
    /** @type {HTMLElement} */ #currentModal = null;
    /** @type {HTMLFormElement} */ #currentForm = null;

    constructor() {
        super();
        this.#keydownCapture = this.#keydownCapture.bind(this);
    }

    connectedCallback() {
        this.#template = this.querySelector('template');
    }

    disconnectedCallback() {}

    close() {
        this.#currentModal.querySelector('dialog')?.close();
        this.#currentModal.remove();
        this.#currentModal = null;
        this.#currentForm = null;
        this.#focusTargets = [];
        this.onclick = null;
        this.onkeydown = null;
        document.removeEventListener('keydown', this.#keydownCapture);
        document.documentElement.classList.remove('disable-scrolling');
    }

    /**
     * @param {object} param0
     * @param {string|null} param0.title
     * @param {string|null} param0.prompt
     * @param {PopupInput[]} param0.inputs
     * @param {PopupButton[]} param0.buttons
     */
    create({title, prompt, inputs = [], buttons = [{}]}) {
        if (!this.#template) {
            // TODO: Implement proper notification
            console.error('No modal popup template found');
            return;
        }

        /** @type {DocumentFragment} */
        const clone = this.#template.content.cloneNode(true);
        
        this.#currentModal = clone.firstElementChild;

        const dialog = this.#currentModal.querySelector('dialog');

        const heading = dialog.querySelector('h1');
        const body = dialog.querySelector('modal-body');
        const form = body.querySelector('form');
        const buttonList = dialog.querySelector('menu');

        heading.textContent = title?.trim();
        if (!heading.textContent)
            heading.remove();

        const bodyText = prompt?.trim();
        if (bodyText) {
            const div = document.createElement('div');
            div.textContent = bodyText;
            body.append(div);
        }

        if (!inputs?.length)
            form.remove();
        else
            this.#currentForm = form;

        for (const [index, input] of inputs.entries()) {
            if (input.type === 'contenteditable')
                form.append(this.#createContentEditable(input, index));
            else
                form.append(this.#createInputItem(input, index));
        }

        for (const button of buttons)
            buttonList.append(this.#createButtonItem(button));

        this.#focusTargets = [ dialog, ...form.querySelectorAll('input'), ...buttonList.querySelectorAll('button') ];

        document.documentElement.classList.add('disable-scrolling');
        document.addEventListener('keydown', this.#keydownCapture);
        this.append(clone);
        dialog.focus();
    }

    /**
     * @param {PopupButton} param0
     * @returns {HTMLLIElement}
     */
    #createButtonItem({text, type, noValidation, quickCancel, callbackFn}) {
        const listItem = document.createElement('li');
        const button = document.createElement('button');
        listItem.append(button);

        button.type = 'button';

        if (callbackFn && typeof callbackFn !== 'function') {
            button.textContent = '[Error]';
            button.classList.add('btn-warn');
            return listItem;
        }

        button.textContent = text?.trim();
        button.textContent ||= 'Cancel';
        
        switch (type) {
            case 'warn':
                button.classList.add('btn-warn');
                break;

            case 'primary':
                button.classList.add('btn-primary');
                
                if (!this.#currentForm)
                    break;

                this.#currentForm.onkeydown = (event) => {
                    if (event.key === 'Enter' || event.key === 'Return') {
                        button.focus();
                        event.stopPropagation();
                        event.preventDefault();
                    }
                };
                break;

            default:
                button.classList.add('btn-secondary');
                break;
        }

        if (quickCancel) {
            this.onclick = (event) => {
                if (event.target === this.#currentModal) {
                    callbackFn?.call(this);
                    this.close();
                }
            };

            this.onkeydown = (event) => {
                if (event.key === 'Esc') {
                    callbackFn?.call(this);
                    this.close();
                }
            };
        }

        button.addEventListener('click', () => {
            if (!noValidation && this.#currentForm && !this.#currentForm.checkValidity()) {
                return;
            }

            if (this.#currentForm)
                callbackFn?.call(this, new FormData(this.#currentForm));
            else
                callbackFn?.call(this);

            this.close();
        });

        return listItem;
    }

    /**
     * @param {PopupInput} param0 
     * @param {number} index 
     * @returns {HTMLElement}
     */
    #createContentEditable({name, labelText, content, optional}, index) {
        const div = document.createElement('div');

        if (!name || !labelText) {
            console.error('Missing values in createContentEditable argument');
            div.textContent = 'Error';
            return div;
        }

        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.required = !optional;
        input.id = `modal-popup-input-${index}`;
       
        const label = document.createElement('label');
        label.textContent = labelText;
        label.htmlFor = input.id;
        label.append(input);

        /** @type {ContentInputElement} */
        const editable = document.createElement('content-input');
        if (content)
            editable.appendWithin(...content);

        editable.addEventListener('change', () => {
            input.value = editable.contentHTML;
        });

        div.append(label, editable);

        return div;
    }

    /**
     * @param {PopupInput} param0
     * @param {number} index 
     * @returns {HTMLDivElement}
     */
    #createInputItem({type, name, labelText, value, minMax, checked, optional}, index) {
        const div = document.createElement('div');

        if (!type || !name || !labelText) {
            console.error('Missing values in createInputItem argument');
            div.textContent = 'Error';
            return div;
        }

        const label = document.createElement('label');
        const input = document.createElement('input');
        const text = document.createTextNode(labelText.trim());

        input.type = type;
        input.name = name;
        input.required = !optional;
        input.id = `modal-popup-input-${index}`;
        label.htmlFor = input.id;
        
        if (value)
            input.value = `${value}`.trim();

        switch (type) {
            case 'checkbox':
            case 'radio':
                input.checked = !!checked;
                label.append(input, text);
                break;

            case 'number':
                input.min = minMax?.[0] ?? '';
                input.max = minMax?.[1] ?? '';
            default:
                input.placeholder = input.required ? 'Required' : 'Optional';
                label.append(text, input);
                break;
        }

        div.append(label);
        return div;
    }

    /**
     * @param {KeyboardEvent} event 
     * @param {boolean} event.shiftKey
     */
    #focusTrap({ shiftKey }) {
        if (!this.#focusTargets?.length)
            return;

        if (this.#focusTargets.length === 1) {
            this.#focusTargets[0].focus();
            return;
        }

        const activeIndex = this.#focusTargets.indexOf(document.activeElement);

        if (shiftKey) {
            if (activeIndex < 1) {
                this.#focusTargets.at(-1).focus();
                return;
            }

            this.#focusTargets.at(activeIndex-1).focus();
            return;
        }

        if (activeIndex === this.#focusTargets.length - 1) {
            this.#focusTargets[0].focus();
            return;
        }

        this.#focusTargets[activeIndex + 1].focus();
        return;
    }

    /** @param {KeyboardEvent} event */
    #keydownCapture = (event) => {
        switch (event.key) {
            case 'Tab':
                event.preventDefault();
                this.#focusTrap(event);
                return;

            case 'Escape':
                event.preventDefault();
                this.close();
                return;
        }
    }
}

customElements.define('modal-popup-component', ModalPopupComponent);

/** @type {ModalPopupComponent} */
export const modalPopupComponent = document.querySelector('modal-popup-component');

/**
 * @typedef PopupInput
 * @type {object}
 * @property {'contenteditable'|'text'|'number'|'url'|'radio'|'checkbox'} type
 * @property {string} name
 * @property {string} labelText
 * @property {string|number} [value]
 * @property {[number, number]} minMax
 * @property {Node[]} [content]
 * @property {boolean} [checked]
 * @property {boolean} [optional]
 */

/**
 * @typedef PopupButton
 * @type {object}
 * @property {string} [text]
 * @property {'primary'|'secondary'|'warn'} [type]
 * @property {boolean} [noValidation]
 * @property {boolean} [quickCancel]
 * @property {(inputData?: FormData) => void} [callbackFn]
 */