import { ProjectEditor } from "../../../../components/projects";
import { QuickVideo } from "../../../../components/quick-video";
export default async function Page({params,searchParams}:{params:Promise<{projectId:string}>;searchParams:Promise<{edit?:string}>}){
 const {projectId}=await params;
 return (await searchParams).edit==="brief" ? <ProjectEditor projectId={projectId}/> : <QuickVideo key={projectId} savedId={projectId}/>;
}
