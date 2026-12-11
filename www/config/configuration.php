<?php declare(strict_types=1);

define('DEBUG_VERBOSE_DB_ERRORS', true);

define('PATH_HOMEPAGE', 'pages/blog.php');
define('PATH_BLOG_PREFIX', 'blog');
define('PATH_API_DIR', 'api');
define('PATH_VIEW_DIR', '../views');
define('PATH_COMPONENT_MODULE_DIR_ALIAS', 'js/components');
define('PATH_COMPONENTS_DIR', 'components');
define('PATH_REALPAGES_DIR', 'pages');
define('PATH_ERROR403', '../templates/errors/403.php');
define('PATH_ERROR404', '../templates/errors/404.php');
define('PATH_CSS_DEFAULT', 'css/style.css');
define('PATH_IMAGE_GALLERY', 'images/gallery');

$path_var_dir = '../var';
define('PATH_TEMP_DIR', "$path_var_dir/tmp");
define('PATH_LOG_DIR', "$path_var_dir/log");

define('SPECIAL_PATHS', [
    'login' => PATH_REALPAGES_DIR . '/account/login.php'
]);

define('SITE_TITLE', 'JediMB.net');
define('SITE_TAGLINE', 'Cool tagline goes here. In theory.');
define('SITE_AUTHOR', 'JediMB');
define('SITE_CREATEDYEAR', '2025');
define('SITE_VIEW', 'default.php');

define('COOKIE_USER_KEY', 'userId');
define('COOKIE_TOKEN_KEY', 'token');
define('COOKIE_VALIDATOR_KEY', 'validator');
define('COOKIE_EXPIRATION', '1 year');

define('SESSION_STATUS_KEY', 'account_loggedin');
define('SESSION_TOKEN_KEY', 'account_token');
define('SESSION_USER_KEY', 'account_user');

define('UPLOAD_IMAGE_SIZE_LIMIT', 2097152);
define('UPLOAD_IMAGE_MIME_TYPES', [
    "image/png" => "png",
    "image/jpeg" => "jpg"
]);

define('INPUT_LENGTH', [
    'username' => [ 'min' => 5, 'max' => 50 ],
    'password' => [ 'min' => 10, 'max' => 100 ],
    'gallery_title' => [ 'min' => 1, 'max' => 50 ],
    'gallery_description' => [ 'min' => 10, 'max' => 250 ],
    'image_title' => [ 'min' => 1, 'max' => 50 ],
    'image_description' => [ 'min' => 10, 'max' => 500 ],
    'page_title' => [ 'min' => 1, 'max' => 50 ],
    'page_description' => [ 'min' => 10, 'max' => 250 ],
    'page_sociallink' => [ 'min' => 1, 'max' => 100 ],
    'blog_permalink_title' => [ 'min' => 0, 'max' => 50 ],
    'constant_name' => [ 'min' => 1, 'max' => 50 ],
    'constant_value' => [ 'min' => 1, 'max' => 512 ]
]);


define('EDITOR_ALLOWED_INLINE_TAGS', [
    'b' => [ 'name' => 'Bold' ],
    'content-link' => [ 'name' => 'Hyperlink', 'attributes' => [ 'data-href', 'data-title', 'data-aria-label' ] ],
    'i' => [ 'name' => 'Italics' ],
    's' => [ 'name' => 'Strikethrough' ],
    'u' => [ 'name' => 'Underline' ],
    'br' => [ 'name' => 'Line break' ]
]);
define('EDITOR_ALLOWED_BLOCK_TAGS', [
    'div' => [ 'name' => 'Text' ],
    'h2' => [ 'name' => 'Heading 2' ],
    'h3' => [ 'name' => 'Heading 3' ],
    'h4' => [ 'name' => 'Heading 4' ],
    'h5' => [ 'name' => 'Heading 5' ],
    'h6' => [ 'name' => 'Heading 6' ],
    'hr' => [ 'name' => 'Horizontal rule' ],
    'img-gallery' => [ 'name' => 'Image gallery' ],
    'img-wrapper' => [ 'name' => 'Image wrapper' ],
    'ol' => [ 'name' => 'Ordered list' ],
    'p' => [ 'name' => 'Paragraph' ],
    'ul' => [ 'name' => 'Unordered list' ]
]);

define('REGEX_PATH_WITH_PAGE', '/^(?:(.+)\/)?(\d{1,7})\/?$/');
define('REGEX_BLOG_PATH', '/^'. PATH_BLOG_PREFIX .'(\/\d{4}\/\d{2}\/\d{2}\/[a-z\d\-]*)$/');

define('REGEX_PHP', [
    'constant_name' => '/^[A-Z][A-Z0-9_]*$/',
    'default_text' => '/^(?!\s)[\w@.,!?\-\' à-æÀ-Æè-ïÈ-Ïò-öÒ-Öø-ýØ-Ýÿ]+$/',
    'username' => '/^(?!\s)[\w@.!?\-\' à-æÀ-Æè-ïÈ-Ïò-öÒ-Öø-ýØ-Ýÿ]+(?<!\s)$/',
    'password' => '/^(?=.*[a-z])(?=.*[A-Z])[\w@.!#$&?*+\-\$£€à-æÀ-Æè-ïÈ-Ïò-öÒ-Öø-ýØ-Ýÿ]+$/',
    'keyword' => '/^(?!\s)[a-z0-9\-\' à-æè-ïò-öø-ýÿ]+[a-z0-9à-æè-ïò-öø-ýÿ]$/',
    'mastolink' => '/^http[s]?:\/\/([-.a-z0-9]+)\/@([-.a-z0-9]+)\/([0-9]+)$/',
    'permalink_title' => '/^[a-z\d\-]*$/',
    'permalink_date_title' => '/^\/(\d{4}\/\d{2}\/\d{2})\/([a-z\d\-]*)$/',
    'email' => '/(?!.*\.{2,})^(mailto:)?[\w\-\.\%\/\+]{1,64}\@[\w\.]{1,64}\.[a-zA-Z0-9\-]{1,32}$/',
    'url' => '/^(((ftp|http|https):\/\/)|(\/)|(..\/))(\w+:{0,1}\w*@)?(\S+)(:[0-9]+)?(\/|\/([\w#!:.?+=&%@!\-\/]))?$/',
    'pagebreak_tag' => '/<hr page-break(?:="")?>/'
]);

// Copied and pasted with the front-slashes removed to avoid frequent trimming
define('REGEX_HTML', [
    'constant_name' => '^[A-Z][A-Z0-9_]*$',
    'default_text' => '^(?!\s)[\w@.,!?\-\' à-æÀ-Æè-ïÈ-Ïò-öÒ-Öø-ýØ-Ýÿ]+$',
    'username' => '^(?!\s)[\w@.!?\-\' à-æÀ-Æè-ïÈ-Ïò-öÒ-Öø-ýØ-Ýÿ]+(?<!\s)$',
    'password' => '^(?=.*[a-z])(?=.*[A-Z])[\w@.!#$&?*+\-\$£€à-æÀ-Æè-ïÈ-Ïò-öÒ-Öø-ýØ-Ýÿ]+$',
    'keyword' => '^(?!\s)[a-z0-9\-\' à-æè-ïò-öø-ýÿ]+[a-z0-9à-æè-ïò-öø-ýÿ]$',
    'mastolink' => '^http[s]?:\/\/([-.a-z0-9]+)\/@([-.a-z0-9]+)\/([0-9]+)$',
    'permalink_title' => '^[a-z\d\-]*$',
    'permalink_date_title' => '^\/(\d{4}\/\d{2}\/\d{2})\/([a-z\d\-]*)$',
    'email' => '(?!.*\.{2,})^(mailto:)?[\w\-\.\%\/\+]{1,64}\@[\w\.]{1,64}\.[a-zA-Z0-9\-]{1,32}$',
    'url' => '^(((ftp|http|https):\/\/)|(\/)|(..\/))(\w+:{0,1}\w*@)?(\S+)(:[0-9]+)?(\/|\/([\w#!:.?+=&%@!\-\/]))?$',
    'pagebreak_tag' => '<hr page-break(?:="")?>'
]);

define('META_DESCRIPTION', "JediMB's indie website");
define('META_KEYWORDS', 'indie, programming, games, blog, webdev');

define('TEXT_BLOG_POST_READ_MORE', 'Read more...');
define('TEXT_INVALID_REQUEST', 'Invalid request method');
define('TEXT_MALFORMED_REQUEST', 'Malformed request body');
define('TEXT_IMAGE_SIZE_LIMIT', 'Uploaded image exceeds size limit');
define('TEXT_IMAGE_COULD_NOT_BE_CREATED', 'Failed to create file');
define('TEXT_IMAGE_DISALLOWED_TYPE', 'Disallowed image content type: ');
define('TEXT_NOT_LOGGED_IN', 'User not logged in');
define('TEXT_INSUFFICIENT_PERMISSIONS', 'Insufficient user permissions');
define('TEXT_USERNAME', 'username');
define('TEXT_PASSWORD', 'password');
define('TEXT_INPUT_MISSING', ' required');
define('TEXT_INPUT_TOOSHORT', ' too short');
define('TEXT_INPUT_TOOLONG', ' too long');
define('TEXT_INPUT_MISMATCH', ' format invalid');
define('TEXT_USERNAME_LENGTH', INPUT_LENGTH['username']['min'] . '&ndash;' . INPUT_LENGTH['username']['max'] . ' characters.');
define('TEXT_PASSWORD_LENGTH', INPUT_LENGTH['password']['min'] . '&ndash;' . INPUT_LENGTH['password']['max'] . ' characters.');
define('TEXT_USERNAME_CHARS', 'A-Z, ÅÄÖÆØ, accented vowels, numbers, apostrophes, spaces between words, and @.!?-.');
define('TEXT_PASSWORD_CHARS', 'Uppercase and lowercase characters required. A-Z, ÅÄÖÆØ, accented vowels, numbers, and @.!#$&?*+-$£€.');
define('TEXT_INCORRECT_LOGIN', 'Incorrect username or password');
define('TEXT_CONFIG_CHARS', 'A-Z, ÅÄÖÆØ, accented vowels, numbers, apostrophes, spaces between words, and @.,!?-.');
define('TEXT_CONFIG_ITEM_CHARS', 'Lowercase characters, numbers, apostrophes, and spaces between words.');

define('PAGE_ADMIN_TITLE', 'Administration');
define('PAGE_ADMIN_SECTION_SITE', 'Site settings');

define('PAGINATION_PAGE_SIZE', 10);

define('DB_OPTIONS', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
define('DB_DATETIME_FORMAT', 'Y-m-d H:i:s.u e');
define('DB_DATETIME_FORMAT_FALLBACK', 'Y-m-d H:i:s e');

define('INVALID_USER_AGENTS', [
        'anthropic-ai',
        'claude-web',
        'applebot-extended',
        'bytespider',
        'ccbot',
        'chatgpt-user',
        'cohere-ai',
        'diffbot',
        'facebookbot',
        'googleother',
        'google-extended',
        'gptbot',
        'imagesiftbot',
        'perplexitybot',
        'omigilibot',
        'omigili',
]);

define('MENU_MAIN', [
    [
        'title' => 'Projects',
        'submenu' => [
            [
                'title' => 'Project A',
                'url' => '/projects/project-a',
                'description' => 'This is a project.'
            ],
            [
                'title' => 'Project B',
                'url' => '/projects/project-b',
                'description' => 'This is another project a significantly longer description, as you may very well see.'
            ]
        ]
    ],
    [
        'title' => 'About me',
        'url' => '/about'
    ]
]);

define('META_CONSTANTS', [
    'cookieUserKey' => COOKIE_USER_KEY,
    'cookieTokenKey' => COOKIE_TOKEN_KEY,
    'cookieValidatorKey' => COOKIE_VALIDATOR_KEY,
    'imageGalleryPath' => '/' . PATH_IMAGE_GALLERY . '/'
]);