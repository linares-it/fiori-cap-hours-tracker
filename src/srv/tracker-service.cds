using { tracker as db } from '../db/schema';

@path: '/odata/v4/tracker'
service TrackerService {
    @readonly
    entity Clientes        as projection on db.Clientes;

    @readonly
    entity ServiceManagers as projection on db.ServiceManagers;

    @readonly
    entity TiposTicket     as projection on db.TiposTicket;

    entity RegistrosHH     as projection on db.RegistrosHH;
}
