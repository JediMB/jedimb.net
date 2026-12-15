import SVG from "/js/utilities/svg.utility.js";

export default class ContentTableElement extends HTMLElement {
    #shadowRoot;
    #toolbar;

    #content;
    /** @type {HTMLTableElement} */ #table;
    /** @type {HTMLTableCaptionElement} */ #caption;
    /** @type {HTMLTableColElement} */ #colgroup;
    /** @type {HTMLTableSectionElement} */ #head;
    /** @type {HTMLTableSectionElement} */ #body;
    /** @type {HTMLTableSectionElement} */ #foot;

    /** @type {HTMLElement} */ #activeElement;

    #btnCaption;
    #btnHead;
    #btnFoot;

    #rowCount = 0;
    #columnCount = 0;

    constructor() {
        super();
        this.#shadowRoot = this.attachShadow({ mode: 'closed' });

        const toolbar = document.createElement('table-toolbar');
        this.#shadowRoot.append(toolbar);
        this.#toolbar = toolbar;

        this.#content = document.createElement('div');
        this.#shadowRoot.append(this.#content);

        this.#btnCaption = SVG.createButton({
            defaultState: {title: 'Toggle table caption', symbolId: '#svg-table-caption'},
            onClick: () => {
                if (this.#btnCaption.classList.contains('active')) {
                    this.#caption.remove();
                    this.#btnCaption.classList.remove('active');
                }
                else
                    this.#addCaption();
            },
            appendTo: toolbar
        });

        this.#btnHead = SVG.createButton({
            defaultState: {title: 'Toggle table head', symbolId: '#svg-table-head'},
            onClick: () => {
                if (this.#btnHead.classList.contains('active')) {
                    this.#head.remove();
                    this.#btnHead.classList.remove('active');
                }
                else
                    this.#addHead();

            },
            appendTo: toolbar
        });
        this.#btnFoot = SVG.createButton({
            defaultState: {title: 'Toggle table foot', symbolId: '#svg-table-foot'},
            onClick: () => {
                if (this.#btnFoot.classList.contains('active')) {
                    this.#foot.remove();
                    this.#btnFoot.classList.remove('active');
                }
                else
                    this.#addFoot();
            },
            appendTo: toolbar
        });

        const btnCellType = SVG.createButton({
            defaultState: {title: 'Toggle heading', symbolId: '#svg-table-header-cell'},
            onClick: () => {
                if (!(this.#activeElement instanceof HTMLTableCellElement))
                    return console.error('Trying to toggle table cell mode without a table cell');

                btnCellType.disabled = true;

                const makeHeader = !btnCellType.classList.contains('active');
                const oldCell = this.#activeElement;

                const newCell = document.createElement(makeHeader ? 'th' : 'td');
                newCell.append(...oldCell.childNodes);
                newCell.contentEditable = 'plaintext-only';

                if (makeHeader) {
                    newCell.scope = oldCell.parentElement.parentElement.localName === 'thead'
                        ? 'col'
                        : 'row';
                }

                oldCell.replaceWith(newCell);
                this.#activeElement = newCell;
                newCell.focus();
                btnCellType.classList.toggle('active', makeHeader);
                btnCellType.disabled = false;
            },
            appendTo: toolbar,
            disabled: true
        });

        const btnColumns = SVG.createButton({
            defaultState: {title: 'Change column count', symbolId: '#svg-table-columns'},
            appendTo: toolbar
        });

        const btnRows = SVG.createButton({
            defaultState: {title: 'Change row count', symbolId: '#svg-table-rows'},
            appendTo: toolbar
        });

        const clickFocus = (event) => {
            /** @type {HTMLElement} */
            const target = event.target;
            this.#activeElement = target;

            btnCellType.disabled = !(target instanceof HTMLTableCellElement);
            btnCellType.classList.toggle('active', target.localName === 'th');
        };

        this.#content.addEventListener('click', clickFocus);
        this.#content.addEventListener('focusin', clickFocus);

        this.#content.addEventListener('focusout', event => {
            /** @type {HTMLElement} */
            const target = event.target;

            if ( (target instanceof HTMLTableCellElement || target instanceof HTMLTableCaptionElement)
                && !target.textContent.trim() )
                target.textContent = '';
        });

        this.#content.addEventListener('mouseover', event => {
            /** @type {HTMLElement} */
            const target = event.target;
            const { clientX: mouseX, clientY: mouseY } = event;

            const cols = [...this.#colgroup.children];

            if (!(target instanceof HTMLTableCellElement) || target.localName !== 'th' || target.scope !== 'col') {
                cols.forEach(c => c.classList.remove('hover'));
                return;
            }

            const hoverCol = cols.find(c => {
                const rect = c.getBoundingClientRect();
                
                if (mouseX < rect.left || mouseX > rect.right)
                    return false;

                if (mouseY < rect.top || mouseY > rect.bottom)
                    return false;

                return true;
            });

            if (!hoverCol || hoverCol.classList.contains('hover'))
                return;

            cols.forEach(c => c.classList.remove('hover'));
            hoverCol.classList.add('hover');
        });

        this.#content.addEventListener('mouseout', () =>
            this.#content.querySelectorAll('col').forEach(c => c.classList.remove('hover'))
        );

        const css = new CSSStyleSheet();
        css.replaceSync(`
            :focus-visible,
            :-moz-focusring {
                outline: var(--_focus-width) var(--_focus-style) var(--_focus-color);
            }

            caption, td, th {
                border: 1px solid black;
                padding: var(--size-s);
                cursor: text;

                &:empty::after {
                    opacity: 0.5;
                    pointer-events: none;
                }
            }

            caption:empty::after { content: 'Caption'; }
            th:empty::after { content: 'Header'; }
            td:empty::after { content: 'Data cell'; }

            tr:has(> th[scope="row"]:hover) > *,
            .hover {
                background-color: var(--clr-accent);
            }

            button {
                display: inline flex;
                flex-direction: row;
                justify-content: center;
                align-items: center;
                cursor: pointer;

                &.active {
                    background-color: var(--clr-primary);
                }
            }
        `);
        this.#shadowRoot.adoptedStyleSheets.push(css);
    }

    connectedCallback() { }

    disconnectedCallback() { }

    /**
     * 
     * @param {string} captionText 
     * @param {number} columnCount 
     * @param {number} rowCount 
     * @param {boolean} useHead 
     * @param {boolean} useFoot 
     */
    createTable(captionText, columnCount, rowCount, useHead, useFoot) {
        if (!columnCount || !rowCount)
            return console.error("Can't create a table without columns and rows");

        this.#rowCount = rowCount;
        this.#columnCount = columnCount;

        const table = document.createElement('table');
        this.#table = table;

        if (captionText)
            this.#addCaption(true, captionText);
        else {
            this.#caption = null;
            this.#btnCaption.classList.remove('active');
        }

        const colgroup = document.createElement('colgroup');
        this.#colgroup = colgroup;
        for (let i = 0; i < columnCount; i++) {
            const col = document.createElement('col');
            colgroup.append(col);
        }
        table.append(colgroup);

        const body = document.createElement('tbody');
        this.#body = body;
        for (let r = 0; r < rowCount; r++) {
            const row = document.createElement('tr');
            for (let c = 0; c < columnCount; c++) {
                const cell = document.createElement('td');
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
            body.append(row);
        }
        table.append(body);


        if (useHead)
            this.#addHead(true);
        else {
            this.#head = null;
            this.#btnHead.classList.remove('active');
        }

        if (useFoot)
            this.#addFoot(true);
        else {
            this.#foot = null;
            this.#btnFoot.classList.remove('active');
        }

        this.#content.replaceChildren(table);
        table.querySelector('td, th, caption').focus();
    }

    #addCaption(forceNew = false, captionText = '') {
        this.#btnCaption.classList.add('active');

        if (!forceNew && this.#caption) {
            this.#table.prepend(this.#caption);
            return;
        }

        const caption = document.createElement('caption');
        this.#caption = caption;
        caption.contentEditable = 'plaintext-only';
        caption.textContent = captionText;
        this.#table.prepend(caption);
    }

    #addHead(forceNew = false) {
        this.#btnHead.classList.add('active');

        if (!forceNew && this.#head) {
            this.#body.before(this.#head);
            return;
        }

        const head = document.createElement('thead');
        this.#head = head;

        const row = document.createElement('tr');
        for (let i = 0; i < this.#columnCount; i++) {
            const cell = document.createElement('th');
            cell.scope = 'col';
            cell.contentEditable = 'plaintext-only';
            row.append(cell);
        }
        head.append(row);
        this.#body.before(head);
    }

    #addFoot(forceNew = false) {
        this.#btnFoot.classList.add('active');

        if (!forceNew && this.#foot) {
            this.#body.after(this.#foot);
            return;
        }

        const foot = document.createElement('tfoot');
        this.#foot = foot;

        const row = document.createElement('tr');
        for (let i = 0; i < this.#columnCount; i++) {
            const cell = document.createElement('td');
            cell.contentEditable = 'plaintext-only';
            row.append(cell);
        }
        foot.append(row);
        this.#body.after(foot);
    }
}

customElements.define('content-table', ContentTableElement);