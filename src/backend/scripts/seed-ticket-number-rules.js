const prefixes = new Map([
  ['SECURITY', 'SEC-'],
  ['MAINTENANCE', 'MNT-'],
  ['POLICY', 'POL-'],
  ['EMAIL', 'EML-'],
  ['NETWORK', 'NET-'],
  ['HARDWARE', 'HW-'],
  ['SOFTWARE', 'SW-'],
  ['ACCOUNT', 'ACC-'],
  ['TIPS', 'TIP-'],
  ['NEWS', 'NEWS-'],
]);

export async function seedTicketNumberRules(conn) {
  // The allocator and the settings form use this same lock to serialize changes.
  await conn.execute('SELECT category_id FROM ticket_number_rules WHERE category_id = 0 FOR UPDATE');
  const [categories] = await conn.query('SELECT c.id, c.code FROM categories c ' +
    'LEFT JOIN ticket_number_rules r ON r.category_id = c.id WHERE r.category_id IS NULL ORDER BY c.id');
  for (const category of categories) {
    const prefix = prefixes.get(category.code) ?? category.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 11);
    await conn.execute(
      'INSERT INTO ticket_number_rules (category_id, prefix, next_number, digits, suffix) VALUES (?, ?, 1, 4, ?)',
      [category.id, prefix.endsWith('-') ? prefix : (prefix || 'REQ') + '-', ''],
    );
  }
  return categories.length;
}
