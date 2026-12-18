import { modalPopupComponent } from "/js/components/modal-popup-component.js";
import Emitter from "/js/utilities/emitter.js";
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

    #rowCount = new Emitter(0);
    #columnCount = new Emitter(0);

    constructor() {
        super();
        this.#shadowRoot = this.attachShadow({ mode: 'closed' });
        this.#content = document.createElement('div');
        this.#toolbar = document.createElement('table-toolbar');

        this.#setupToolbar();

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

            [hidden]:where(:not([hidden="until-found"])) {
                display: none !important;
            }

            table {
                border-collapse: collapse;
            }

            caption {
                margin-bottom: var(--size-xs);
            }

            thead, tbody, tfoot {
                border: var(--size-xs) solid var(--clr-dark);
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
            thead th:empty::after { content: 'Head header'; }
            thead td:empty::after { content: 'Head data'; }
            tfoot th:empty::after { content: 'Foot header'; }
            tfoot td:empty::after { content: 'Foot data'; }

            tr:has(> th[scope="row"]:hover) > *,
            .hover {
                background-color: var(--clr-accent);
            }

            table-toolbar {
                margin-block: var(--size-s);

            }

            table-toolbar,
            toolbar-group {
                display: block flex;
                flex-direction: row;
                gap: var(--size-s);
                padding: var(--size-xs);
                transition: padding 0.25s;
            }

            toolbar-group > toolbar-group {
                padding: 0;
            }

            .drawer {
                border-radius: var(--size-xs);
                background-color: var(--clr-primary-50);
                padding-inline: var(--size-xs);
            }

            button {
                display: inline flex;
                flex-direction: row;
                justify-content: center;
                align-items: center;
                cursor: pointer;

                &.active {
                    background-color: var(--clr-primary-dark);
                    color: var(--clr-light);
                }

                &[disabled] {
                    cursor: auto;
                }
            }

            .save {
                background-color: var(--clr-safe-dark);
                color: var(--clr-light);
            }
        `);
        this.#shadowRoot.adoptedStyleSheets.push(css);
        this.#shadowRoot.append(this.#toolbar);
        this.#shadowRoot.append(this.#content);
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

        this.#rowCount.setValue(rowCount);
        this.#columnCount.setValue(columnCount);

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

        const columnCount = this.#columnCount.getValue();
        const row = document.createElement('tr');
        for (let i = 0; i < columnCount; i++) {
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

        const columnCount = this.#columnCount.getValue();
        const row = document.createElement('tr');
        for (let i = 0; i < columnCount; i++) {
            const cell = document.createElement('td');
            cell.contentEditable = 'plaintext-only';
            row.append(cell);
        }
        foot.append(row);
        this.#body.after(foot);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #addColumns(count, newTotal) {
        const colgroup = this.#colgroup;
        const rows = this.#table.querySelectorAll('tr');

        if (colgroup)
            for (let i = 0; i < count; i++)
                colgroup.append(document.createElement('col'));

        for (const row of rows) {
            for (let i = 0; i < count; i++) {
                const cell = document.createElement('td');
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
        }

        this.#columnCount.setValue(newTotal);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #addRows(count, newTotal) {
        const body = this.#body;
        const columnCount = this.#columnCount.getValue();

        for (let r = 0; r < count; r++) {
            const row = document.createElement('tr');
            for (let c = 0; c < columnCount; c++) {
                const cell = document.createElement('td');
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
            body.append(row);
        }

        this.#rowCount.setValue(newTotal);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #removeColumns(count, newTotal) {
        const colgroup = this.#colgroup;
        const rows = this.#table.querySelectorAll('tr');
        
        if (colgroup){
            let removedCount = 0;
            while (removedCount < count) {
                /** @type {HTMLTableColElement} */
                const col = colgroup.lastElementChild;
                
                const diff = count - (removedCount + col.span);
                if (diff < 0) {
                    col.span = col.span + diff;
                    break;
                }

                col.remove();
                removedCount++;
            }
        }

        /** @type {{rows: number, columns: number}[]} */
        let spans = [];
        for (const row of rows) {
            let removedCount = 0 + spans.map(s => s.columns).reduce((acc, cur) => acc + cur, 0);
            spans = spans.filter(s => {
                s.rows--;
                return s.rows > 0;
            });
            while (removedCount < count) {
                /** @type {HTMLTableCellElement} */
                const cell = row.lastElementChild;

                const remaining = count - removedCount;
                const { colSpan, rowSpan } = cell;
                const diff = remaining - colSpan;

                if (rowSpan > 1) {
                    spans.push({rows: rowSpan - 1, columns: colSpan + diff});
                }

                if  (diff < 0) {
                    cell.colSpan = colSpan - remaining;
                    break;
                }

                cell.remove();
                removedCount += colSpan;
            }
        }

        this.#columnCount.setValue(newTotal);
    }

    /**
     * @param {number} count 
     * @param {number} newTotal 
     */
    #removeRows(count, newTotal) {
        const body = this.#body;

        for (let i = 0; i < count; i++)
            body.lastElementChild.remove();

        const rows = [...body.children].reverse();
        for (let i = 0; i < rows.length; i++) {
            [...rows[i].children].filter(/** @param {HTMLTableCellElement} cell */
                    cell => cell.rowSpan > i+1
                ).forEach(/** @param {HTMLTableCellElement} cell */
                    cell => cell.rowSpan = i+1
                );
        }

        this.#rowCount.setValue(newTotal);
    }

    #setupToolbar() {
        const toolbar = this.#toolbar;
        const cell = document.createElement('toolbar-group');
        const cellContents = document.createElement('toolbar-group');
        const table = document.createElement('toolbar-group');
        const tableContents = document.createElement('toolbar-group');
        tableContents.hidden = true;
        cellContents.hidden = true;

        toolbar.append(cell);
        toolbar.append(table);

        const btnEditTableProperties = SVG.createButton({
            defaultState: {title: 'Edit table properties', symbolId: '#svg-table-edit'},
            onClick: () => {
                btnEditTableProperties.classList.toggle('active');
                tableContents.hidden = !tableContents.hidden;
                table.classList.toggle('drawer')
            },
            appendTo: table
        });

        const btnEditTableContent = SVG.createButton({
            defaultState: {title: 'Edit table contents', symbolId: '#svg-table-cell-edit'},
            onClick: () => {
                btnEditTableContent.classList.toggle('active');
                cellContents.hidden = !cellContents.hidden;
                cell.classList.toggle('drawer');
            },
            appendTo: cell
        });

        table.append(tableContents)
        cell.append(cellContents);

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
            appendTo: tableContents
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
            appendTo: tableContents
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
            appendTo: tableContents
        });

        const columns = document.createElement('toolbar-group');
        tableContents.append(columns);
        const columnsContents = document.createElement('toolbar-group');
        columnsContents.hidden = true;

        const btnColumns = SVG.createButton({
            defaultState: {title: 'Change column count', symbolId: '#svg-table-columns'},
            onClick: () => {
                btnColumns.classList.toggle('active');
                columnsContents.hidden = !columnsContents.hidden;
                columns.classList.toggle('drawer');
            },
            appendTo: columns
        });

        columns.append(columnsContents);

        const columnsInput = document.createElement('input');
        columnsInput.type = 'number';
        columnsInput.size = 2;
        columnsInput.min = 0;
        columnsInput.max = 99;
        this.#columnCount.subscribe({next: value => {
            columnsInput.value = value;
        }}, { getCurrent: true });
        columnsContents.append(columnsInput);

        const btnSaveColumns = SVG.createButton({
            defaultState: {title: 'Save new column count', symbolId: '#svg-check'},
            onClick: () => {
                const newCount = Number(columnsInput.value);
                const difference = newCount - this.#columnCount.getValue();

                if (difference < 0) {
                    modalPopupComponent.create({
                        title: 'Remove columns?',
                        prompt: `Removing the last ${Math.abs(difference)} columns will delete any data in their cells.`,
                        buttons: [
                            { type: 'warn', text: 'Remove', callbackFn: () => {
                                btnColumns.classList.remove('active');
                                columnsContents.hidden = true;
                                columns.classList.remove('drawer');
                                this.#removeColumns(-difference, newCount)
                            }},
                            { type: 'secondary', text: 'Cancel' }
                        ]
                    });
                    return;
                }

                if (difference > 0)
                    this.#addColumns(difference, newCount);

                btnColumns.classList.remove('active');
                columnsContents.hidden = true;
                columns.classList.remove('drawer');
            },
            appendTo: columnsContents
        });
        btnSaveColumns.classList.add('save');

        const rows = document.createElement('toolbar-group');
        tableContents.append(rows);
        const rowsContents = document.createElement('toolbar-group');
        rowsContents.hidden = true;

        const btnRows = SVG.createButton({
            defaultState: {title: 'Change row count', symbolId: '#svg-table-rows'},
            onClick: () => {
                btnRows.classList.toggle('active');
                rowsContents.hidden = !rowsContents.hidden;
                rows.classList.toggle('drawer');
            },
            appendTo: rows
        });

        rows.append(rowsContents);

        const rowsInput = document.createElement('input');
        rowsInput.type = 'number';
        rowsInput.size = 2;
        rowsInput.min = 0;
        rowsInput.max = 99;
        this.#rowCount.subscribe({next: value => {
            rowsInput.value = value;
        }}, { getCurrent: true });
        rowsContents.append(rowsInput);

        const btnSaveRows = SVG.createButton({
            defaultState: {title: 'Save new row count', symbolId: '#svg-check'},
            onClick: () => {
                const newCount = Number(rowsInput.value);
                const difference = newCount - this.#rowCount.getValue();

                if (difference < 0) {
                    modalPopupComponent.create({
                        title: 'Remove rows?',
                        prompt: `Removing the last ${Math.abs(difference)} rows will delete any data in their cells.`,
                        buttons: [
                            { type: 'warn', text: 'Remove', callbackFn: () => {
                                btnRows.classList.remove('active');
                                rowsContents.hidden = true;
                                rows.classList.remove('drawer');
                                this.#removeRows(-difference, newCount);
                            }},
                            { type: 'secondary', text: 'Cancel' }
                        ]
                    });
                    return;
                }

                if (difference > 0)
                    this.#addRows(difference, newCount);

                btnRows.classList.remove('active');
                rowsContents.hidden = true;
                rows.classList.remove('drawer');
            },
            appendTo: rowsContents
        });
        btnSaveRows.classList.add('save');

        /** @type {HTMLButtonElement[]} */
        const cellButtons = [];

        const btnCellType = SVG.createButton({
            defaultState: {title: 'Toggle heading', symbolId: '#svg-table-cell-type'},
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
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellType);

        const btnCellExtendRight = SVG.createButton({
            defaultState: {title: 'Extend cell to the next column', symbolId: '#svg-table-cell-extend-right'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellExtendRight);

        const btnCellExtendDown = SVG.createButton({
            defaultState: {title: 'Extend cell to the next row', symbolId: '#svg-table-cell-extend-down'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellExtendDown);

        const btnCellSplitHorizontally = SVG.createButton({
            defaultState: {title: 'Split merged cell horizontally', symbolId: '#svg-table-cell-split-horizontally'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellSplitHorizontally);

        const btnCellSplitVertically = SVG.createButton({
            defaultState: {title: 'Split merged cell vertically', symbolId: '#svg-table-cell-split-vertically'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnCellSplitVertically);

        const btnColumnLeft = SVG.createButton({
            defaultState: {title: 'Create new column to the left', symbolId: '#svg-table-column-left'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnColumnLeft);

        const btnColumnRight = SVG.createButton({
            defaultState: {title: 'Create new column to the right', symbolId: '#svg-table-column-right'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnColumnRight);

        const btnRowAbove = SVG.createButton({
            defaultState: {title: 'Create new row above', symbolId: '#svg-table-row-above'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnRowAbove);

        const btnRowBelow = SVG.createButton({
            defaultState: {title: 'Create new row below', symbolId: '#svg-table-row-below'},
            appendTo: cellContents,
            disabled: true
        });
        cellButtons.push(btnRowBelow);

        const clickFocus = (event) => {
            /** @type {HTMLElement} */
            const target = event.target;
            this.#activeElement = target;

            const isCell = target instanceof HTMLTableCellElement;
            cellButtons.forEach(btn => btn.disabled = !isCell);
            btnCellType.classList.toggle('active', target.localName === 'th');
        };

        this.#content.addEventListener('click', clickFocus);
        this.#content.addEventListener('focusin', clickFocus);

        this.#content.addEventListener('focusout', event => {
            /** @type {HTMLElement} */
            const target = event.target;

            if (!this.#shadowRoot.contains(event.relatedTarget)) {
                this.#activeElement = null;
                cellButtons.forEach(btn => btn.disabled = true);
                btnCellType.classList.remove('active');
            }

            if ( (target instanceof HTMLTableCellElement || target instanceof HTMLTableCaptionElement)
                && !target.textContent.trim() )
                target.textContent = '';
        });
    }
}

customElements.define('content-table', ContentTableElement);