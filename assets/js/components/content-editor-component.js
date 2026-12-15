import ContentContainerElement from "/js/custom-elements/content-editor/content-container-element.js";
import ContentDividerElement from "/js/custom-elements/content-editor/content-divider-element.js";
import ContentEditable from "/js/framework/custom-elements/content-editable.js";
import ContentListElement from "/js/custom-elements/content-editor/content-list-element.js";
import ContentTableElement from "/js/custom-elements/content-editor/content-table-element.js";
import ContentTextElement from "/js/custom-elements/content-editor/content-text-element.js";
import ContentToolbarElement from "/js/custom-elements/content-editor/content-toolbar-element.js";
import Emitter from "/js/utilities/emitter.js";
import { modalPopupComponent } from "/js/components/modal-popup-component.js";

export default class ContentEditorComponent extends HTMLElement {
    static CONTAINER_NAME = customElements.getName(ContentContainerElement);
    static DIVIDER_NAME = customElements.getName(ContentDividerElement);
    static LIST_NAME = customElements.getName(ContentListElement);
    static TABLE_NAME = customElements.getName(ContentTableElement);
    static TEXT_NAME = customElements.getName(ContentTextElement);
    static TOOLBAR_NAME = customElements.getName(ContentToolbarElement);

    #headingText = new Emitter('');
    /** @type {1|2|3|4|5|6} */ #baseHeadingLevel;
    /** @type {Object.<string, { name: string, attributes: string[] }>} */ #validInlineTags;
    /** @type {Object.<string, { name: string, attributes: string[] }>} */ #validBlockTags;
    #placeholders = { regular: '', focused: '' };

    /** @type {HTMLHeadingElement} */ #heading;
    /** @type {ContentToolbarElement} */ #toolbar;
    /** @type {ContentDividerElement} */ #divider;

    constructor() { super(); }

    connectedCallback() {
        this.setAttribute('tabindex', '0');

        this.#validInlineTags = JSON.parse(this.dataset.validInlineTags) ?? {};
        this.#validBlockTags = JSON.parse(this.dataset.validBlockTags) ?? {};
        this.#baseHeadingLevel = Math.min(Math.max(Math.floor(Number(this.dataset.headingBaseLevel)), 1), 6);

        this.#heading = document.createElement(`h${this.#baseHeadingLevel}`);
        this.prepend(this.#heading);

        this.#headingText.subscribe({next: text => {
            this.#heading.textContent = text;
        }}, {getCurrent: true});

        this.#placeholders.regular = this.dataset.placeholder;
        this.#placeholders.focused = this.dataset.placeholderFocused;

        this.#toolbar = document.createElement(ContentEditorComponent.TOOLBAR_NAME);
        this.#toolbar.setButtonLabels(JSON.parse(this.dataset.toolbarLabels));
        this.appendChild(this.#toolbar);

        this.#divider = this.querySelector(ContentEditorComponent.DIVIDER_NAME)
            ?? document.createElement(ContentEditorComponent.DIVIDER_NAME);
        this.#divider.setText(this.dataset.dividerText);

        this.addEventListener('click', event => this.#toolbarControl(event));
        this.addEventListener('focusin', event => this.#toolbarControl(event));

        this.addEventListener('content-add', event => {
            event.stopPropagation();
            this.#insertNewContainer('beforebegin', this.#toolbar);
        });

        this.addEventListener('content-remove', event => {
            event.stopPropagation();

            /** @type {HTMLElement} */
            const container = this.#toolbar.parentElement;

            if (container === this || !this.contains(container)) {
                console.error('Trying to remove something out of bounds');
                return;
            }
            
            modalPopupComponent.create({
                prompt: this.dataset.removeContainerPrompt,
                buttons: [
                    {
                        text: this.dataset.removeContainerKeepContents,
                        type: 'primary',
                        callbackFn: () => {
                            container.parentElement.append(this.#toolbar);
                            container.replaceWith(...container.children);
                        }
                    },
                    {
                        text: this.dataset.removeContainerYes,
                        type: 'warn',
                        callbackFn: () => {
                            container.parentElement.append(this.#toolbar);
                            container.remove();
                        }
                    },
                    {
                        text: this.dataset.removeContainerNo
                    }
                ]
            })
        });

        this.addEventListener('content-heading', event => {
            event.stopPropagation();
            /** @type {ContentContainerElement} */
            const container = this.#toolbar.parentElement;

            if (container === this) {
                console.error('Trying to insert a heading into content editor root');
                return;
            }

            container.setHeading();
            this.#toolbar.updateConfiguration();
        });

        this.addEventListener(ContentEditorComponent.LIST_NAME,
            /** @param {CustomEvent<{ type: 'ul'|'ol' }} event */
            event => {
                event.stopPropagation();
                
                const contentList = this.#createEditableContent(
                    'list', { altType: event.detail?.type }
                );

                if (this.#toolbar.parentElement === this) {
                    this.#insertNewContainer('beforebegin', this.#toolbar, contentList);
                    contentList.focusWithin();
                    return;
                }

                this.#toolbar.before(contentList);
                this.#toolbar.updateConfiguration();
                contentList.focusWithin();
            }
        );

        this.addEventListener(ContentEditorComponent.TABLE_NAME, event => {
            event.stopPropagation();

            modalPopupComponent.create({
                title: 'New table',
                inputs: [
                    { type: 'text', labelText: 'Caption:', name: 'caption', optional: true },
                    { type: 'checkbox', labelText: 'Use table head', name: 'head', optional: true },
                    { type: 'number', labelText: 'Columns:', name: 'columns', value: 2, minMax: [0, 100] },
                    { type: 'number', labelText: 'Rows:', name: 'rows', value: 2, minMax: [0, 100] },
                    { type: 'checkbox', labelText: 'Use table foot', name: 'foot', optional: true },
                ],
                buttons: [
                    {  type: 'primary', text: 'Create', callbackFn: (inputData) => {
                        /** @type {ContentTableElement} */
                        const contentTable = document.createElement(ContentEditorComponent.TABLE_NAME);
                        contentTable.createTable(
                            inputData.get('caption'),
                            Number(inputData.get('columns')),
                            Number(inputData.get('rows')),
                            !!inputData.get('head'),
                            !!inputData.get('foot')
                        );

                        if (this.#toolbar.parentElement === this) {
                            this.#insertNewContainer('beforebegin', this.#toolbar, contentTable);
                            return;
                        }

                        this.#toolbar.before(contentTable);
                        this.#toolbar.updateConfiguration();
                    }},
                    { type: 'secondary', text: 'Cancel', noValidation: true, quickCancel: true, callbackFn: () => {} }
                ]
            });
        });

        this.addEventListener(ContentEditorComponent.TEXT_NAME,
            /** @param {CustomEvent<{ after: boolean, contents: DocumentFragment }>} event */
            event => {
                event.stopPropagation();
                /** @type {HTMLElement} */
                const source = event.target;

                const contentText = this.#createEditableContent(
                    'text', { contents: event.detail?.contents }
                );

                if (source === this.#toolbar && source.parentElement === this) {
                    this.#insertNewContainer('beforebegin', source, contentText);
                    contentText.focusWithin();
                    return;
                }

                if (event.detail?.after)
                    source.after(contentText);
                else
                    source.before(contentText);

                this.#toolbar.updateConfiguration();
                contentText.focusWithin();
            }
        );

        this.addEventListener('content-divide', event => {
            event.stopPropagation();

            this.#toolbar.before(this.#divider);
        });
    }

    disconnectedCallback() {}

    setHeading(text = '') {
        if (typeof text === 'string') {
            this.#headingText.setValue(text);
            return;
        }

        console.error('Parameter "text" is not of string type');
    }


    /**
     * @param {'text'|'list'} type 
     * @param {object} param1
     * @param {DocumentFragment} [param1.contents] 
     * @param {string} [param1.altType]
     * @returns {ContentEditable|null}
     */
    #createEditableContent(type, { contents, altType } = {}) {
        /** @type {ContentEditable} */
        let editable = null;

        switch (type) {
            case 'text':
                editable = document.createElement(ContentEditorComponent.TEXT_NAME);
                break;
            case 'list':
                editable = document.createElement(ContentEditorComponent.LIST_NAME);
                break;
        }

        if (!editable)
            return null;

        editable.setValidInlineTags(this.#validInlineTags, this.#validBlockTags);
        editable.setPlaceholderText(this.#placeholders.regular, this.#placeholders.focused);

        if (altType)
            editable.setType(altType);

        if (contents)
            editable.appendWithin(contents);

        return editable;
    }

    /** 
     * @param {'beforebegin'|'afterend'} where 
     * @param {HTMLElement &
     * { parentElement: ContentEditorComponent|ContentContainerElement}} anchorElement 
     * @param {...Node} contents 
     * @returns {ContentContainerElement}
     * */
    #insertNewContainer(where, anchorElement, ...contents) {
        /** @type {ContentContainerElement} */
        const container = document.createElement(ContentEditorComponent.CONTAINER_NAME);
        container.setup(anchorElement.parentElement.headingLevel ?? this.#baseHeadingLevel)
        container.append(...contents);
        anchorElement.insertAdjacentElement(where, container);
        container.append(this.#toolbar);
        return container;
    }

    /** 
     * @param {HTMLElement} element  
     * @returns {(ContentEditorComponent|ContentContainerElement)?}
     */
    #findContainer(element) {
        while (element) {
            if (element === this || element.localName === ContentEditorComponent.CONTAINER_NAME)
                return element;

            element = element.parentElement;
        }

        return null;
    }

    /**
     * @param {ContentContainerElement} directionSource 
     * @param {HTMLElement} anchorElement 
     * @param {MouseEvent} mouseEvent 
     * @param {number} mouseEvent.clientX 
     * @param {number} mouseEvent.clientY 
     * @returns {'beforebegin'|'afterend'}
     */
    #getAdjacency(directionSource, anchorElement, { clientX, clientY }) {
        const rect = anchorElement.getBoundingClientRect();

        switch (getComputedStyle(directionSource).flexDirection) {
            case 'row':
                return (rect.left + (0.5 * rect.width)) < clientX
                    ? 'afterend' : 'beforebegin';
            case 'row-reverse':
                return (rect.left + (0.5 * rect.width)) > clientX
                    ? 'afterend' : 'beforebegin';
            case 'column':
                return (rect.top + (0.5 * rect.height)) < clientY
                    ? 'afterend' : 'beforebegin';
            case 'column-reverse':
                return (rect.top + (0.5 * rect.height)) > clientY
                    ? 'afterend' : 'beforebegin';
        }

        console.error('Unexpected flexDirection value');
        return 'afterend';
    }

    /**
     * @param {HTMLElement} element 
     * @param {'beforebegin'|'afterend'} where 
     */
    #putToolbarAdjacentTo(element, where) {
        if (element instanceof HTMLHeadingElement && where === 'beforebegin')
            return;

        element?.insertAdjacentElement(where, this.#toolbar);
    }

    /**
     * @param {FocusEvent} event 
     * @param {HTMLElement} target 
     * @param {ContentContainerElement} container 
     */
    #setToolbarPositionByFocus(event, target, container) {
        // TODO
    }

    /**
     * @param {MouseEvent} event 
     * @param {HTMLElement} target 
     * @param {ContentContainerElement} container 
     */
    #setToolbarPositionByMouse(event, target, container) {
        if (target !== container) {
            target.after(this.#toolbar);
            return;
        }

        for (const child of container.children) {
            if (this.#getAdjacency(container, child, event) === 'beforebegin') {
                this.#putToolbarAdjacentTo(child, 'beforebegin');
                return;
            }
        }

        container.append(this.#toolbar);
    }

    /** @param {PointerEvent|FocusEvent} event */
    #toolbarControl(event) {
        /** @type {HTMLElement} */
        let target = event.target;

        if (target instanceof ContentToolbarElement)
            return;

        const date = new Date();
        this.nextElementSibling.textContent = `${date.getSeconds()}.${date.getMilliseconds()} : ${target.localName}`;

        const container = this.#findContainer(target);

        if (!container) {
            console.error('No container found');
            return;
        }

        if (target !== container) {
            target = Array.from(container.children).find(child => child.contains(target));
        }

        if (event.type.includes('click'))
            this.#setToolbarPositionByMouse(event, target, container);
        else
            this.#setToolbarPositionByFocus(event, target, container);
    }
}

customElements.define('content-editor-component', ContentEditorComponent);
