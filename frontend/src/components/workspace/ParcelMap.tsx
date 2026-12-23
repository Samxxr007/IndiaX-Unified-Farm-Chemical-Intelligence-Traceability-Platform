import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
export default function ParcelMap({fields}:{fields:{id:string,name:string,latitude?:number|null,longitude?:number|null,areaHectares:number}[]}){
 const points=fields.filter(f=>f.latitude!=null&&f.longitude!=null);
 return <section className="ix-card"><h2>Parcel locations</h2><p>Recorded coordinates only. Markers do not represent surveyed field boundaries.</p>{points.length?<MapContainer key={points.map(p=>p.id).join(',')} bounds={points.length>1?points.map(p=>[p.latitude!,p.longitude!]):undefined} center={[points[0].latitude!,points[0].longitude!]} zoom={13} style={{height:320,borderRadius:9,zIndex:0}}><TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors"/>{points.map(p=><CircleMarker key={p.id} center={[p.latitude!,p.longitude!]} radius={9} pathOptions={{color:'#1b4d3e',fillOpacity:.7}}><Popup>{p.name} · {p.areaHectares} ha</Popup></CircleMarker>)}</MapContainer>:<p>No coordinates recorded. Add a parcel with latitude and longitude to display it.</p>}</section>;
}
