import {
  PERMISSION,
  PERMISSION_SECTION,
  PERMISSION_SECTIONS,
  PERMISSIONS,
  SECTION_OF_PERMISSION
} from '../../src/index.js'

describe('the sections of the permissions', () => {
  it('hold every permission of the catalog exactly once', () => {
    const grouped = PERMISSION_SECTIONS.flatMap(({ permissions }) => permissions)

    expect(grouped).toHaveLength(PERMISSIONS.length)
    expect(new Set(grouped)).toEqual(new Set(PERMISSIONS))
    expect(Object.keys(SECTION_OF_PERMISSION).sort()).toEqual([...PERMISSIONS].sort())
  })

  it('are each listed once, and none is empty', () => {
    expect(PERMISSION_SECTIONS.map(({ section }) => section)).toEqual(Object.values(PERMISSION_SECTION))
    for (const { permissions } of PERMISSION_SECTIONS) expect(permissions.length).toBeGreaterThan(0)
  })

  it('keep the permissions of a section in the order of the catalog', () => {
    const access = PERMISSION_SECTIONS.find(({ section }) => section === PERMISSION_SECTION.Access)

    expect(access?.permissions).toEqual([PERMISSION.RolesManage, PERMISSION.AdminsManage])
  })
})
