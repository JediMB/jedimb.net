<?php declare(strict_types=1);

namespace App\Models\DTO;

use InvalidArgumentException;
use App\Abstract\DbBase;
use App\Models\DB\BlogPost;
use App\Models\Exceptions\InputException;
use App\Utils\DateTime;
use App\Utils\Input;

class BlogPostDTO extends DbBase {
    public string $permalink;
    public string $title;
    public string $description;
    public string $contentShort;
    public ?string $contentRest;
    public ?string $mastolink;
    public bool $isHidden;
    public bool $isPinned;
    public ?string $scheduledOn;

    public function __construct(array $input) {
        parent::__construct($input);

        $errors = [];

        $this->title = Input::verifyRequiredTextInput('title', $input, INPUT_LENGTH['page_title'], $errors, REGEX_PHP['default_text']);
        $this->description = Input::verifyRequiredTextInput('description', $input, INPUT_LENGTH['page_description'], $errors, REGEX_PHP['default_text']);
        
        $allowedTags = array_keys(EDITOR_ALLOWED_INLINE_TAGS + EDITOR_ALLOWED_BLOCK_TAGS);

        $this->contentShort = strip_tags($input['contentShort'], $allowedTags);
        
        $this->contentRest = empty($input['contentRest'])
            ? null
            : strip_tags($input['contentRest'], $allowedTags);

        $this->mastolink = Input::verifyOptionalTextInput('mastolink', $input, INPUT_LENGTH['page_sociallink'], $errors, REGEX_PHP['url']);

        $this->isPinned = $input['isPinned'];
        $this->isHidden = $input['isHidden'];
        $this->scheduledOn = $input['scheduledOn'];

        $this->permalink = DateTime::toPermadateString(DateTime::parse($this->scheduledOn))
            . Input::verifyRequiredTextInput('permalink', $input, INPUT_LENGTH['blog_permalink_title'], $errors, REGEX_PHP['permalink_title']);

        if (!empty($errors))
            throw new InputException(__CLASS__, $errors);
    }

    public static function update(BlogPost &$object, BlogPostDTO $source, ?int $userId = null) {
        if ($object->id !== $source->id)
            throw new InvalidArgumentException('Incorrect Blog Post id in update call');

        $object->title = $source->title;
        $object->description = $source->description;
        $object->contentShort = $source->contentShort;
        $object->contentRest = $source->contentRest;
        $object->mastolink = $source->mastolink;
        $object->isPinned = $source->isPinned;
        $object->isHidden = $source->isHidden;

        if (!$object->publishedOn)
            $object->permalink = $source->permalink;

        if ($userId)
            $object->userId = $userId;
    }
}
