-- Sample data for testing. Import after schema.sql.
-- Every account below uses the password: demo1234
USE bookle;
 
INSERT INTO users (fName, email, password, role, status, dateRegister) VALUES
('Ana Admin',      'admin@bookle.test',     '$2y$10$cT9eYg.hKbGr4zpdovGKDePhEbCcBtyW2hAkziZ7k.WU4UzfRCJau', 'Admin',     'Active',   NOW() - INTERVAL 200 DAY),
('Luis Librarian', 'librarian@bookle.test', '$2y$10$cT9eYg.hKbGr4zpdovGKDePhEbCcBtyW2hAkziZ7k.WU4UzfRCJau', 'Librarian', 'Active',   NOW() - INTERVAL 180 DAY),
('Maria Santos',   'member@bookle.test',    '$2y$10$cT9eYg.hKbGr4zpdovGKDePhEbCcBtyW2hAkziZ7k.WU4UzfRCJau', 'Member',    'Active',   NOW() - INTERVAL 90 DAY),
('Jose Reyes',     'jose@bookle.test',      '$2y$10$cT9eYg.hKbGr4zpdovGKDePhEbCcBtyW2hAkziZ7k.WU4UzfRCJau', 'Member',    'Active',   NOW() - INTERVAL 60 DAY),
('Lia Cruz',       'lia@bookle.test',       '$2y$10$cT9eYg.hKbGr4zpdovGKDePhEbCcBtyW2hAkziZ7k.WU4UzfRCJau', 'Member',    'Inactive', NOW() - INTERVAL 30 DAY);
 
INSERT INTO categories (bookGenre) VALUES
('Fiction'), ('Science'), ('History'), ('Technology'), ('Filipiniana');
 
INSERT INTO books (title, author, publisher, datePublication, category_id, shelfLoc, status) VALUES
('Noli Me Tangere',          'Jose Rizal',        'Penguin Classics', '2006-01-01', 5, 'F-01', 'Available'),
('El Filibusterismo',        'Jose Rizal',        'Penguin Classics', '2011-03-01', 5, 'F-02', 'Available'),
('A Brief History of Time',  'Stephen Hawking',   'Bantam',           '1998-09-01', 2, 'S-10', 'Available'),
('Clean Code',               'Robert C. Martin',  'Prentice Hall',    '2008-08-01', 4, 'T-04', 'Available'),
('The Pragmatic Programmer', 'Andrew Hunt',       'Addison-Wesley',   '2019-09-13', 4, 'T-05', 'Available'),
('Sapiens',                  'Yuval Noah Harari', 'Harper',           '2015-02-10', 3, 'H-07', 'Available'),
('The Hobbit',               'J. R. R. Tolkien',  'Houghton Mifflin', '1997-09-01', 1, 'F-11', 'Available'),
('Cosmos',                   'Carl Sagan',        'Ballantine',       '2013-10-01', 2, 'S-03', 'Available'),
('Guns, Germs, and Steel',   'Jared Diamond',     'W. W. Norton',     '2017-03-07', 3, 'H-02', 'Available');
 