import InitialComponents from '@theme-original/MDXComponents';
import Badge from "./Badge";
import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import BlogCTA from '@site/src/components/BlogCTA'
import FusionBlogCTA from '@site/src/components/FusionBlogCTA'
import TestimonialCard from '@site/src/components/TestimonialCard'
import TLDR from '@site/src/components/TLDR'
import CollapsibleTip from '@site/src/components/CollapsibleTip';
import Figure from '@site/src/components/Figure';
import DocsIntroCard from '@site/src/components/docs/DocsIntroCard';
import Video from '@site/src/components/Video';

import YouTubeEmbed from '@site/src/components/webinars/YouTubeEmbed';

import DocCardList from '@theme/DocCardList';



import DockerDiscoverPostgres from '../../../docs/shared/commands/DockerDiscoverPostgres.mdx'
import DockerSyncPostgres from '../../../docs/shared/commands/DockerSyncPostgres.mdx'
import DockerSyncWithStatePostgres from '../../../docs/shared/commands/DockerSyncWithStatePostgres.mdx'






import MongoDBSourceConfig from '../../../docs/shared/config/MongoDBSourceConfig.mdx'

import MySQLSourceConfig from '../../../docs/shared/config/MySQLSourceConfig.mdx'
import MySQLToIcebergDatatypes from '../../../docs/shared/config/MySQLToIcebergDatatypes.mdx'

import PostgresSourceConfig from '../../../docs/shared/config/PostgresSourceConfig.mdx'
import PostgresToIcebergDatatypes from '../../../docs/shared/config/PostgresToIcebergDatatypes.mdx'

import MSSQLSourceConfig from '../../../docs/shared/config/MSSQLSourceConfig.mdx'
import MSSQLToIcebergDatatypes from '../../../docs/shared/config/MSSQLToIcebergDatatypes.mdx'
import DB2SourceConfig from '../../../docs/shared/config/DB2SourceConfig.mdx'
import DB2ToIcebergDatatypes from '../../../docs/shared/config/DB2ToIcebergDatatypes.mdx'

import OracleSourceConfig from '../../../docs/shared/config/OracleSourceConfig.mdx'
import OraclePermissions from '../../../docs/shared/config/OraclePermissions.mdx'
import OracleToIcebergDatatypes from '../../../docs/shared/config/OracleToIcebergDatatypes.mdx'

import KafkaSourceConfig from '../../../docs/shared/config/KafkaSourceConfig.mdx'



import S3SourceConfig from '../../../docs/shared/config/S3SourceConfig.mdx'
import S3SourceConfigIAM from '../../../docs/shared/config/S3SourceConfigIAM.mdx'
import S3SourceConfigDetails from '../../../docs/shared/config/S3SourceConfigDetails.mdx'
import S3SourceConfigCSV from '../../../docs/shared/config/S3SourceConfigCSV.mdx'
import S3SourceConfigJSON from '../../../docs/shared/config/S3SourceConfigJSON.mdx'
import S3SourceConfigParquet from '../../../docs/shared/config/S3SourceConfigParquet.mdx'
import S3SourceConfigXML from '../../../docs/shared/config/S3SourceConfigXML.mdx'
import S3ToIcebergDatatypes from '../../../docs/shared/config/S3ToIcebergDatatypes.mdx'

import LocalParquetConfig from '../../../docs/shared/config/LocalParquetConfig.mdx'
import DockerParquetConfig from '../../../docs/shared/config/DockerParquetConfig.mdx'
import S3Config from '../../../docs/shared/config/S3Config.mdx'
import S3ConfigGCS from '../../../docs/shared/config/S3ConfigGCS.mdx'
import S3ConfigDetails from '../../../docs/shared/config/S3ConfigDetails.mdx'
import S3ConfigUIDetails from '../../../docs/shared/config/S3ConfigUIDetails.mdx'

import GlueIcebergWriterConfig from '../../../docs/shared/config/GlueIcebergWriterConfig.mdx'
import GlueIcebergWriterUIConfigDetails from '../../../docs/shared/config/GlueIcebergWriterUIConfigDetails.mdx'

import RESTIcebergWriterConfig from '../../../docs/shared/config/RESTIcebergWriterConfig.mdx'
import RESTIcebergWriterConfigDetails from '../../../docs/shared/config/RESTIcebergWriterConfigDetails.mdx'
import RESTIcebergWriterUIConfigDetails from '../../../docs/shared/config/RESTIcebergWriterUIConfigDetails.mdx'

import HiveIcebergWriterConfig from '../../../docs/shared/config/HiveIcebergWriterConfig.mdx'
import HiveIcebergWriterConfigDetails from '../../../docs/shared/config/HiveIcebergWriterConfigDetails.mdx'
import HiveIcebergWriterUIConfigDetails from '../../../docs/shared/config/HiveIcebergWriterUIConfigDetails.mdx'

import AdditionalReferences from '../../../docs/shared/AdditionalReferences.mdx'
import CatalogQuery from '../../../docs/shared/CatalogQuery.mdx'

import SupportedSources from '../../../docs/shared/SupportedSources.mdx'


import Faq from '../../components/olake/Faq';
import Quiz from '../../components/blog/Quiz/Quiz';


const MDXComponents = {
  ...InitialComponents,
  Badge,
  //   Image,
  //   img,
  //   Img: img,
  Tabs,
  TabItem,
  BlogCTA,
  FusionBlogCTA,
  TestimonialCard,
  TLDR,
  CollapsibleTip,
  Figure,
  DocsIntroCard,
  Video,
  DocCardList,



  DockerDiscoverPostgres,
  DockerSyncPostgres,
  DockerSyncWithStatePostgres,






  MongoDBSourceConfig,

  MySQLSourceConfig,
  MySQLToIcebergDatatypes,
  
  PostgresSourceConfig,
  PostgresToIcebergDatatypes,

  MSSQLSourceConfig,
  MSSQLToIcebergDatatypes,
  DB2SourceConfig,
  DB2ToIcebergDatatypes,

  OracleSourceConfig,
  OraclePermissions,
  OracleToIcebergDatatypes,

  KafkaSourceConfig,



  S3SourceConfig,
  S3SourceConfigIAM,
  S3SourceConfigDetails,
  S3SourceConfigCSV,
  S3SourceConfigJSON,
  S3SourceConfigParquet,
  S3SourceConfigXML,
  S3ToIcebergDatatypes,

  S3Config,
  S3ConfigGCS,
  S3ConfigDetails,
  S3ConfigUIDetails,
  LocalParquetConfig,
  DockerParquetConfig,

  GlueIcebergWriterConfig,
  GlueIcebergWriterUIConfigDetails,

  RESTIcebergWriterConfig,
  RESTIcebergWriterConfigDetails,
  RESTIcebergWriterUIConfigDetails,

  HiveIcebergWriterConfig,
  HiveIcebergWriterConfigDetails,
  HiveIcebergWriterUIConfigDetails,

  AdditionalReferences,
  CatalogQuery,
  YouTubeEmbed,

  SupportedSources,


  Faq,
  Quiz
};

export default MDXComponents;
