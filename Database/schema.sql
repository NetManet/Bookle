-- Import order: schema.sql, then seed.sql.

/* 
   When borrowings is added, give its user_id and book_id foreign keys the default
   ON DELETE RESTRICT: the API then answers 409 IN_USE when a member or a book that
   has borrowing records is deleted.
*/
DROP DATABASE IF EXISTS bookle;
CREATE DATABASE bookle CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE bookle;

CREATE TABLE IF NOT EXISTS users (
    user_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    fName        VARCHAR(100) NOT NULL,
    email        VARCHAR(150) NOT NULL,
    password     VARCHAR(255) NOT NULL,                       -- bcrypt hash
    role         ENUM('Member','Librarian','Admin') NOT NULL DEFAULT 'Member',
    status       ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
    dateRegister DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_users_email (email),
    KEY idx_users_role (role)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
    category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    bookGenre   VARCHAR(80) NOT NULL,
    PRIMARY KEY (category_id),
    UNIQUE KEY uq_categories_genre (bookGenre)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS books (
    book_id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
    title           VARCHAR(255) NOT NULL,
    author          VARCHAR(150) NOT NULL,
    publisher       VARCHAR(150) NULL,
    datePublication DATE NULL,
    category_id     INT UNSIGNED NOT NULL,
    shelfLoc        VARCHAR(30) NOT NULL,
    status          ENUM('Available','Borrowed') NOT NULL DEFAULT 'Available',
    PRIMARY KEY (book_id),
    KEY idx_books_title (title),
    KEY idx_books_author (author),
    KEY idx_books_category (category_id),
    KEY idx_books_status (status),
    CONSTRAINT fk_books_category FOREIGN KEY (category_id) REFERENCES categories (category_id)
) ENGINE=InnoDB;

-- user_id is null so it still exist upon an acocunts deletion
CREATE TABLE IF NOT EXISTS activity_logs (
    log_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     INT UNSIGNED NULL,
    action_type VARCHAR(50) NOT NULL,
    timestamp   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (log_id),
    KEY idx_logs_user (user_id),
    KEY idx_logs_time (timestamp),
    CONSTRAINT fk_logs_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- added: since current schema does not create it. So it adds table includes all the columnns referenced by Api/v1/Models/borrow.php--

CREATE TABLE IF NOT EXISTS borrowings (
    borrowing_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id      INT UNSIGNED NOT NULL,
    book_id      INT UNSIGNED NOT NULL,
    issued_by    INT UNSIGNED NOT NULL,
    dateBorrowed DATE NOT NULL,
    dueDate      DATE NOT NULL,
    dateReturned DATE NULL,
    status       ENUM('Borrowed', 'Returned')
                 NOT NULL DEFAULT 'Borrowed',

    PRIMARY KEY (borrowing_id),

    KEY idx_borrowings_user (user_id),
    KEY idx_borrowings_book (book_id),
    KEY idx_borrowings_issued_by (issued_by),
    KEY idx_borrowings_status (status),
    KEY idx_borrowings_due_date (dueDate),

    CONSTRAINT fk_borrowings_user
        FOREIGN KEY (user_id)
        REFERENCES users (user_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_borrowings_book
        FOREIGN KEY (book_id)
        REFERENCES books (book_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_borrowings_issuer
        FOREIGN KEY (issued_by)
        REFERENCES users (user_id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;


