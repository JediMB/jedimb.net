import SVG from "/js/utilities/svg.utility.js";

export default class ContentTableElement extends HTMLElement {
    #isSetup = false;

    #shadowRoot;
    #table;

    #addCaption;
    #addFirstRow;

    constructor() {
        super();

        this.#shadowRoot = this.attachShadow({ mode: 'closed' });
        this.#table = document.createElement('table');
        this.#shadowRoot.append(this.#table);

        const css = new CSSStyleSheet();
        css.replaceSync(`
            caption, tr, td, th {
                border: 1px solid black;
                width: 1em;
                height: 1em;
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

        const table = document.createElement('table');

        if (captionText) {
            const caption = document.createElement('caption');
            caption.contentEditable = 'plaintext-only';
            caption.textContent = captionText;
            table.append(caption);
        }

        if (useHead) {
            const head = document.createElement('thead');
            const row = document.createElement('tr');
            for (let i = 0; i < columnCount; i++) {
                const cell = document.createElement('th');
                cell.scope = 'col';
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
            head.append(row);
            table.append(head);
        }

        const body = document.createElement('tbody');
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

        if (useFoot) {
            const foot = document.createElement('tfoot');
            const row = document.createElement('tr');
            for (let i = 0; i < columnCount; i++) {
                const cell = document.createElement('th');
                cell.scope = 'col';
                cell.contentEditable = 'plaintext-only';
                row.append(cell);
            }
            foot.append(row);
            table.append(foot);
        }

        this.#table.replaceWith(table);
        this.#table = table;
        table.querySelector('td, th, caption').focus();
    }
}

customElements.define('content-table', ContentTableElement);