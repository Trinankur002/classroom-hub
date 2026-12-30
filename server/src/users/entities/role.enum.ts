export enum Role {
  SuperAdmin = 'SuperAdmin',
  InstitutionAdmin = 'InstitutionAdmin',
  SystemUser = 'SystemUser', // Legacy deprecated role; inspect & explicitly migrate before removal
  Teacher = 'Teacher',
  Student = 'Student',
}
