-- Migration 003: Film Crafts Taxonomy (24 Crafts across departments)

CREATE TABLE crafts_taxonomy (
    id SERIAL PRIMARY KEY,
    department VARCHAR(100) NOT NULL,
    craft_name VARCHAR(100) NOT NULL,
    UNIQUE(department, craft_name)
);

-- Seed the 24 film crafts
INSERT INTO crafts_taxonomy (department, craft_name) VALUES
    -- Direction
    ('Direction', 'Director'),
    ('Direction', 'Assistant Director'),
    -- Camera
    ('Camera', 'Cinematographer'),
    ('Camera', 'Camera Operator'),
    ('Camera', 'Gaffer'),
    ('Camera', 'Grip'),
    -- Sound
    ('Sound', 'Sound Designer'),
    ('Sound', 'Boom Operator'),
    ('Sound', 'Sound Mixer'),
    -- Editing
    ('Post-Production', 'Editor'),
    ('Post-Production', 'Colorist'),
    ('Post-Production', 'VFX Artist'),
    -- Production
    ('Production', 'Producer'),
    ('Production', 'Line Producer'),
    ('Production', 'Production Manager'),
    -- Art
    ('Art', 'Production Designer'),
    ('Art', 'Art Director'),
    ('Art', 'Set Decorator'),
    -- Costume & Makeup
    ('Costume & Makeup', 'Costume Designer'),
    ('Costume & Makeup', 'Makeup Artist'),
    ('Costume & Makeup', 'Hair Stylist'),
    -- Writing
    ('Writing', 'Screenwriter'),
    -- Cast
    ('Cast', 'Actor'),
    -- Music
    ('Music', 'Composer');
