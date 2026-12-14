<?php declare(strict_types=1);

use App\Components\ContentEditorComponent;
use App\Utils\CSSRenderer;

/** @var ContentEditorComponent $data */
/** @var string $baseClass */
/** @var string $baseId */

?>

<content-editor-component
    data-remove-container-prompt="Are you sure you want to remove this container and all its contents?"
    data-remove-container-yes="Yes"
    data-remove-container-no="No"
    data-remove-container-keep-contents="Keep contents"
    data-divider-text="Preview ends"
    data-heading-base-level="2"
    data-placeholder="Click here to input text..."
    data-placeholder-focused="Start typing to input text..."
    data-valid-inline-tags="<?= htmlspecialchars(json_encode(EDITOR_ALLOWED_INLINE_TAGS)) ?>"
    data-valid-block-tags="<?= htmlspecialchars(json_encode(EDITOR_ALLOWED_BLOCK_TAGS)) ?>"
    data-toolbar-labels="<?= htmlspecialchars(json_encode([
        'content' => [
            'create' => 'Add content box',
            'remove' => 'Remove content box',
            'columns' => 'Change content to side-by-side',
            'rows' =>  'Change content to above-and-below',
            'divider' => 'Place content divider'
        ],
        'heading' => 'Add a level %n heading',
        'text' => 'Add text',
        'list' => [
            'ordered' => 'Add a numbered list',
            'unordered' => 'Add a bullet list'
        ],
        'table' => 'Add a table'
    ])) ?>"
></content-editor-component>
<div></div>
<div></div>

<?php CSSRenderer::add($baseClass, <<<CSS
    content-editor-component {
        display: block flex;
        flex-direction: column;
        gap: var(--size-s);
        width: 100%;
        height: 30em;
        overflow: scroll;

        border-radius: var(--size-xs);
        padding: var(--size-xs) calc(var(--size-xs) * 2);
        background-color: var(--clr-light);
        color: var(--clr-dark);
    }

    content-container {
        display: block flex;
        flex-direction: column;
        gap: var(--size-s);
        flex-shrink: 0;
        box-sizing: content-box;
        min-height: 1em;
        min-width: 1em;
        padding: 1em;
        cursor: pointer;

        & :is(h2, h3, h4, h5, h6):not([contenteditable]) {
            cursor: pointer;
        }

        & > content-toolbar { flex-direction: row; }
        
        &[data-content-direction="row"] {
            flex-direction: row;

            & > content-toolbar { flex-direction: column; }
        }
    }

    content-invalid-heading {
        display: block;
        text-decoration: line-through;

        &::before {
            margin-right: 1em;
            color: var(--clr-warn-dark);
            content: '❌';
            text-decoration: none;
        }
    }

    content-text {
        box-sizing: content-box;
        min-height: 1em;
        min-width: 1em;
        padding: 1em;
    }

    content-editor-component {
        & content-container {
            border: 1px dashed red;

            &:has(> content-toolbar) {
                background-color: var(--clr-accent);

                & content-container {
                    background-color: var(--clr-accent-dark);
                }
            }
        }
    }
CSS) ?>
