import { useApp } from '../context/AppContext';
import { apiClient } from './client';
import { demoRequest } from './demo';
export function usePortalApi(){
 const {isDemo,user}=useApp();
 return {
  get:<T,>(endpoint:string):Promise<T>=>isDemo?demoRequest(endpoint,user?.role||'FARMER'):apiClient.get<T>(endpoint),
  post:<T,>(endpoint:string,body:any):Promise<T>=>isDemo?demoRequest(endpoint,user?.role||'FARMER',body):apiClient.post<T>(endpoint,body)
 };
}
