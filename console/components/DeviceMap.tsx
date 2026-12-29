"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, Circle, Polyline, TileLayer, ZoomControl, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export type TrailPoint = { lat: number; lng: number; ts: number; at?: number };

type Props = {
  lat: number;
  lng: number;
  accuracy?: number;
  trail?: TrailPoint[];
  stale?: boolean;
};

function dotIcon(stale: boolean) {
  return L.divIcon({
    className: "",
    html: `<div class="gd-marker${stale ? " gd-marker-stale" : ""}"><span class="gd-marker-ping"></span><span class="gd-marker-dot"></span></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

/**
 * Keeps Leaflet in step with the React layout: recenters when a new fix lands
 * and re-measures when the container changes size (rotate, resize, panel open).
 */
function MapBridge({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();

  useEffect(() => {
    map.setView([lat, lng]);
  }, [lat, lng, map]);

  useEffect(() => {
    const el = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(el);
    return () => observer.disconnect();
  }, [map]);

  return null;
}

export default function DeviceMap({ lat, lng, accuracy, trail = [], stale = false }: Props) {
  const color = stale ? "#F4B860" : "#5FE3A1";
  const icon = useMemo(() => dotIcon(stale), [stale]);
  const path = useMemo(
    () => trail.slice(-500).map((p) => [p.lat, p.lng] as [number, number]),
    [trail]
  );

  return (
    <div className="h-full w-full">
      <MapContainer
        center={[lat, lng]}
        zoom={16}
        maxZoom={19}
        zoomControl={false}
        scrollWheelZoom
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution="Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19}
          maxNativeZoom={16}
        />
        <TileLayer
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19}
          maxNativeZoom={16}
        />
        <MapBridge lat={lat} lng={lng} />
        <ZoomControl position="bottomright" />
        {path.length > 1 && (
          <>
            <Polyline positions={path} pathOptions={{ color: "#5CC8FF", weight: 7, opacity: 0.14 }} />
            <Polyline positions={path} pathOptions={{ color: "#5CC8FF", weight: 2.5, opacity: 0.9 }} />
          </>
        )}
        {typeof accuracy === "number" && accuracy > 0 && (
          <Circle
            center={[lat, lng]}
            radius={accuracy}
            pathOptions={{ color, fillColor: color, fillOpacity: 0.1, weight: 1, opacity: 0.7 }}
          />
        )}
        <Marker position={[lat, lng]} icon={icon} />
      </MapContainer>
    </div>
  );
}
