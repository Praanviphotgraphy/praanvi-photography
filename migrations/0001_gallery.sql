PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS gallery_categories (
 slug TEXT PRIMARY KEY,
 name TEXT NOT NULL UNIQUE,
 sort_order INTEGER NOT NULL DEFAULT 100,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS gallery_images (
 id TEXT PRIMARY KEY,
 category_slug TEXT NOT NULL REFERENCES gallery_categories(slug),
 object_key TEXT NOT NULL UNIQUE,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 alt_text TEXT NOT NULL DEFAULT '',
 mime_type TEXT NOT NULL,
 byte_size INTEGER NOT NULL DEFAULT 0,
 sort_order INTEGER NOT NULL DEFAULT 100,
 published INTEGER NOT NULL DEFAULT 1 CHECK(published IN (0,1)),
 is_cover INTEGER NOT NULL DEFAULT 0 CHECK(is_cover IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_gallery_public ON gallery_images(published,category_slug,sort_order,created_at);
INSERT OR IGNORE INTO gallery_categories(slug,name,sort_order) VALUES
('wedding','Wedding Photography',10),('prewedding','Pre-Wedding',20),('postwedding','Post-Wedding',30),
('maternity','Maternity',40),('newborn','Newborn & Baby',50),('family','Family Portraits',60),
('events','Birthday & Events',70),('frames','Photo Frames & Albums',80),('prints','High Quality Photo Prints',90),
('gifts','Personalized Photo Gifts',100),('passport','Passport & Visa Photos',110),
('management','Event Management',120),('drone','Drone & Cinematic Video',130);
