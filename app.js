var map = L.map('map').setView([-34.6, -58.4], 10);

var osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png');

var topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png');

osm.addTo(map);

var baseMaps = {
    "OSM": osm,
    "Topográfico": topo
};

L.control.layers(baseMaps, overlayMaps).addTo(map);


// CAPAS
var capaBarcos = L.layerGroup().addTo(map);
var capaTrayectorias = L.layerGroup().addTo(map);
var trayectorias = {};

function crearIcono(rumbo, velocidad = 0, enAlerta = false) {

    let color = enAlerta ? "red" : (velocidad > 15 ? "orange" : "lime");
    let size = velocidad > 15 ? 28 : 20;

    return L.divIcon({
        html: `<div style="
            transform: rotate(${rumbo}deg);
            font-size: ${size}px;
            color:${color};
            text-shadow: 0 0 3px black;
        ">➤</div>`,
        className: "",
        iconSize: [size, size]
    });
}



var iconoAlerta = L.icon({
    iconUrl: 'https://cdn-icons-png.flaticon.com/512/565/565547.png',
    iconSize: [30, 30]
});


// CONTROL DE CAPAS 👇
var overlayMaps = {
    "Barcos": capaBarcos,
    "Trayectorias": capaTrayectorias
};

L.control.layers(null, overlayMaps).addTo(map);

var drawnItems = new L.FeatureGroup();
map.addLayer(drawnItems);

// Control de dibujo
var drawControl = new L.Control.Draw({
    draw: {
        polygon: true,
        rectangle: true,
        circle: false,
        marker: false,
        polyline: false
    },
    edit: {
        featureGroup: drawnItems
    }
});
map.addControl(drawControl);

var markers = [];

// Cuando se dibuja un polígono
map.on(L.Draw.Event.CREATED, function (event) {
    var layer = event.layer;
    drawnItems.clearLayers(); // solo un polígono activo
    drawnItems.addLayer(layer);

    filtrarPuntos(layer);
});

// Función para filtrar puntos
function filtrarPuntos(polygonLayer) {

    let contador = 0;

    markers.forEach(function(marker) {

        var latlng = marker.getLatLng();

        if (isPointInsidePolygon(latlng, polygonLayer)) {
            marker.addTo(capaBarcos);

            contador++;
        } else {
            capaBarcos.removeLayer(marker);

        }
    });

    document.getElementById("contador").innerText = contador;
}


// Función simple de detección
function isPointInsidePolygon(point, polygon) {
    return leafletPip.pointInLayer([point.lng, point.lat], polygon).length > 0;
}

// Cargar archivos
document.getElementById('fileInput').addEventListener('change', function(e) {

    var file = e.target.files[0];
    if (!file) return;

    // CSV
    if (file.name.endsWith(".csv")) {

        Papa.parse(file, {
            header: true,
            complete: function(results) {

                markers.forEach(m => capaBarcos.removeLayer(m));
                trayectorias = {};
capaTrayectorias.clearLayers();

                markers = [];
                results.data.forEach(function(row, index) {


                    var lat = parseFloat(row.lat);
                    var lon = parseFloat(row.lon);

                    if (!isNaN(lat) && !isNaN(lon)) {

                        var id = "barco_" + index;

                        var rumbo = parseFloat(row.rumbo) || 0;
var velocidad = parseFloat(row.velocidad) || 0;

var marker = L.marker([lat, lon], {
    icon: crearIcono(rumbo, velocidad, false)
});

marker.rumbo = rumbo;
marker.velocidad = velocidad;



                        trayectorias[id] = [[lat, lon]];
                        marker.id = id;

                      marker.bindPopup(`
    <b>${row.nombre || "Sin nombre"}</b><br>
    Velocidad: ${row.velocidad || "-"} nudos<br>
    Rumbo: ${row.rumbo || "-"}<br>
    Lat: ${lat}<br>
    Lon: ${lon}
`);

                        marker.addTo(capaBarcos);
                        markers.push(marker);
                    }
                });

                actualizarTabla();
            }
        });

    // 🛰️ GEOTIFF (ACÁ VA)
    } else if (file.name.endsWith(".tif") || file.name.endsWith(".tiff")) {

        var reader = new FileReader();

        reader.onload = function() {

            parseGeoraster(reader.result).then(function(georaster) {

                var layer = new GeoRasterLayer({
                    georaster: georaster,
                    opacity: 0.7
                });

                layer.addTo(map);
                map.fitBounds(layer.getBounds());
            });
        };

        reader.readAsArrayBuffer(file);
    }
});

function actualizarTabla() {

    var tbody = document.querySelector("#tabla tbody");
    tbody.innerHTML = "";

    markers.forEach(function(marker, index) {

        var latlng = marker.getLatLng();

        var row = document.createElement("tr");

        row.innerHTML = `
            <td>${index + 1}</td>
            <td>${latlng.lat.toFixed(4)}</td>
            <td>${latlng.lng.toFixed(4)}</td>
        `;

        // Click → zoom al punto
        row.addEventListener("click", function() {
            map.setView(latlng, 15);
            marker.openPopup();
        });

        tbody.appendChild(row);
    });
}
function moverBarcos() {

    capaTrayectorias.clearLayers();

    var hayAlerta = false;

    markers.forEach(function(marker) {

        var poligono = drawnItems.getLayers()[0];

        var latlng = marker.getLatLng();

        var rumboRad = marker.rumbo * Math.PI / 180;
var velocidad = marker.velocidad || 10;

var nuevaLat = latlng.lat + Math.cos(rumboRad) * velocidad * 0.00001;
var nuevaLon = latlng.lng + Math.sin(rumboRad) * velocidad * 0.00001;


        marker.setLatLng([nuevaLat, nuevaLon]);

        var rumbo = marker.rumbo || 0;


        // 🔴 ALERTA vs NORMAL
        if (poligono && isPointInsidePolygon(marker.getLatLng(), poligono)) {

    marker.setIcon(crearIcono(marker.rumbo, marker.velocidad, true));
    hayAlerta = true;

} else {

    marker.setIcon(crearIcono(marker.rumbo, marker.velocidad, false));
}


        var id = marker.id;

        if (!trayectorias[id]) {
            trayectorias[id] = [];
        }

        trayectorias[id].push([nuevaLat, nuevaLon]);

        if (trayectorias[id].length > 20) {
            trayectorias[id].shift();
        }

        var linea = L.polyline(trayectorias[id], {
            color: 'blue',
            weight: 2,
            opacity: 0.7
        });

        capaTrayectorias.addLayer(linea);
    });

    var alertaDiv = document.getElementById("alerta");
    var audio = document.getElementById("alarma");

    if (hayAlerta) {
        alertaDiv.style.display = "block";
        audio.play();
    } else {
        alertaDiv.style.display = "none";
    }

    actualizarTabla();
}


setInterval(moverBarcos, 2000);

function exportarCSV() {

    let csv = "lat,lon\n";

    markers.forEach(function(marker) {

        if (capaBarcos.hasLayer(marker)) {

            var latlng = marker.getLatLng();
            csv += latlng.lat + "," + latlng.lng + "\n";
        }
    });

    var blob = new Blob([csv], { type: 'text/csv' });
    var url = URL.createObjectURL(blob);

    var a = document.createElement("a");
    a.href = url;
    a.download = "barcos_filtrados.csv";
    a.click();
}
