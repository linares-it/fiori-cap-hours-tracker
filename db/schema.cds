namespace tracker;

entity Clientes {
    key ID     : String(36);
        nombre : String(120) not null;
}

entity ServiceManagers {
    key ID     : String(36);
        nombre : String(120) not null;
}

entity TiposTicket {
    key code : String(10);
        name : String(60) not null;
}

entity RegistrosHH {
    key ID             : UUID;
        codigo         : String(40) not null;
        cliente        : Association to Clientes;
        tipo           : Association to TiposTicket;
        descripcion    : String(500);
        fecha          : Date not null;
        funcional      : String(120);
        serviceManager : Association to ServiceManagers;
        hh             : Decimal(5, 2) not null;
}
